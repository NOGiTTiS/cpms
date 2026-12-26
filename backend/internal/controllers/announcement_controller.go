package controllers

import (
	"fmt"
	"html"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"tunorth-cpms-backend/internal/config"
	"tunorth-cpms-backend/internal/models"
	"tunorth-cpms-backend/internal/services"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	announcementOrderSQL         = "is_pinned DESC, CASE priority WHEN 'URGENT' THEN 1 WHEN 'IMPORTANT' THEN 2 ELSE 3 END ASC, created_at DESC"
	announcementMaxAttachmentSz  = 10 * 1024 * 1024 // 10 MB
	announcementTelegramMaxChars = 200
)

var allowedAnnouncementExts = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
	".pdf":  true,
	".doc":  true,
	".docx": true,
	".xls":  true,
	".xlsx": true,
	".ppt":  true,
	".pptx": true,
}

type AnnouncementController struct {
	db       *gorm.DB
	cfg      *config.Config
	telegram *services.TelegramService
}

func NewAnnouncementController(db *gorm.DB, cfg *config.Config, tg *services.TelegramService) *AnnouncementController {
	return &AnnouncementController{db: db, cfg: cfg, telegram: tg}
}

type AnnouncementPayload struct {
	Title          string  `json:"title"`
	Content        *string `json:"content"`
	Priority       string  `json:"priority"`
	TargetRole     string  `json:"target_role"`
	TargetRoom     *string `json:"target_room"`
	AcademicYear   *string `json:"academic_year"`
	IsPinned       bool    `json:"is_pinned"`
	IsActive       *bool   `json:"is_active"`
	IsPublic       bool    `json:"is_public"`
	AttachmentPath *string `json:"attachment_path"`
	AttachmentName *string `json:"attachment_name"`
	LinkURL        *string `json:"link_url"`
	LinkLabel      *string `json:"link_label"`
	PublishAt      *string `json:"publish_at"`
	ExpiresAt      *string `json:"expires_at"`
	NotifyTelegram bool    `json:"notify_telegram"`
}

type validatedAnnouncement struct {
	Title          string
	Content        *string
	Priority       models.AnnouncementPriority
	TargetRole     models.AnnouncementTargetRole
	TargetRoom     *string
	AcademicYear   *string
	IsPinned       bool
	IsActive       bool
	IsPublic       bool
	AttachmentPath *string
	AttachmentName *string
	LinkURL        *string
	LinkLabel      *string
	PublishAt      *time.Time
	ExpiresAt      *time.Time
}

func validateAnnouncementPayload(req *AnnouncementPayload) (*validatedAnnouncement, error) {
	title := strings.TrimSpace(req.Title)
	if title == "" {
		return nil, fmt.Errorf("กรุณาระบุหัวข้อประกาศ")
	}
	if utf8.RuneCountInString(title) > 300 {
		return nil, fmt.Errorf("หัวข้อประกาศต้องไม่เกิน 300 ตัวอักษร")
	}

	priorityRaw := strings.ToUpper(strings.TrimSpace(req.Priority))
	if priorityRaw == "" {
		priorityRaw = string(models.AnnouncementPriorityNormal)
	}
	priority := models.AnnouncementPriority(priorityRaw)
	switch priority {
	case models.AnnouncementPriorityNormal, models.AnnouncementPriorityImportant, models.AnnouncementPriorityUrgent:
	default:
		return nil, fmt.Errorf("ระดับความสำคัญไม่ถูกต้อง")
	}

	targetRoleRaw := strings.ToUpper(strings.TrimSpace(req.TargetRole))
	if targetRoleRaw == "" {
		targetRoleRaw = string(models.AnnouncementTargetAll)
	}
	targetRole := models.AnnouncementTargetRole(targetRoleRaw)
	switch targetRole {
	case models.AnnouncementTargetAll, models.AnnouncementTargetStudent, models.AnnouncementTargetTeacher:
	default:
		return nil, fmt.Errorf("กลุ่มเป้าหมายไม่ถูกต้อง")
	}

	targetRoom := trimOptionalString(req.TargetRoom)
	if targetRoom != nil && utf8.RuneCountInString(*targetRoom) > 50 {
		return nil, fmt.Errorf("ชื่อห้องเรียนเป้าหมายต้องไม่เกิน 50 ตัวอักษร")
	}

	academicYear := trimOptionalString(req.AcademicYear)
	if academicYear != nil && utf8.RuneCountInString(*academicYear) > 20 {
		return nil, fmt.Errorf("ปีการศึกษาต้องไม่เกิน 20 ตัวอักษร")
	}

	content := trimOptionalString(req.Content)

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	// Enforce public announcement safety: only ALL roles without room restriction can be public
	isPublic := req.IsPublic
	if targetRole != models.AnnouncementTargetAll || targetRoom != nil {
		isPublic = false
	}

	attachmentPath := trimOptionalString(req.AttachmentPath)
	if attachmentPath != nil {
		normalized := filepath.ToSlash(*attachmentPath)
		if strings.Contains(normalized, "..") || strings.Contains(*attachmentPath, `\`) || !strings.HasPrefix(normalized, "announcements/") {
			return nil, fmt.Errorf("พาธไฟล์แนบไม่ถูกต้อง")
		}
		attachmentPath = &normalized
	}

	attachmentName := trimOptionalString(req.AttachmentName)
	if attachmentName != nil {
		safeName := filepath.Base(*attachmentName)
		if utf8.RuneCountInString(safeName) > 255 {
			runes := []rune(safeName)
			safeName = string(runes[:255])
		}
		attachmentName = &safeName
	}

	linkURL := trimOptionalString(req.LinkURL)
	if linkURL != nil {
		parsedURL, err := parseSubmissionLinkURL(*linkURL)
		if err != nil {
			return nil, fmt.Errorf("ลิงก์ภายนอกไม่ถูกต้อง (ต้องขึ้นต้นด้วย http:// หรือ https://)")
		}
		linkURL = &parsedURL
	}

	linkLabel := trimOptionalString(req.LinkLabel)
	if linkLabel != nil && utf8.RuneCountInString(*linkLabel) > 150 {
		return nil, fmt.Errorf("ชื่อปุ่มลิงก์ต้องไม่เกิน 150 ตัวอักษร")
	}

	publishAt, err := parseStepDeadline(req.PublishAt)
	if err != nil {
		return nil, fmt.Errorf("รูปแบบวันเริ่มเผยแพร่ไม่ถูกต้อง")
	}

	expiresAt, err := parseStepDeadline(req.ExpiresAt)
	if err != nil {
		return nil, fmt.Errorf("รูปแบบวันสิ้นสุดการแสดงผลไม่ถูกต้อง")
	}

	if publishAt != nil && expiresAt != nil && !expiresAt.After(*publishAt) {
		return nil, fmt.Errorf("วันสิ้นสุดการแสดงผลต้องอยู่หลังวันเริ่มเผยแพร่")
	}

	return &validatedAnnouncement{
		Title:          title,
		Content:        content,
		Priority:       priority,
		TargetRole:     targetRole,
		TargetRoom:     targetRoom,
		AcademicYear:   academicYear,
		IsPinned:       req.IsPinned,
		IsActive:       isActive,
		IsPublic:       isPublic,
		AttachmentPath: attachmentPath,
		AttachmentName: attachmentName,
		LinkURL:        linkURL,
		LinkLabel:      linkLabel,
		PublishAt:      publishAt,
		ExpiresAt:      expiresAt,
	}, nil
}

func canManageAnnouncement(role models.UserRole, userID uuid.UUID, ann *models.Announcement) bool {
	if role == models.RoleAdmin {
		return true
	}
	if role == models.RoleTeacher && ann != nil && ann.CreatedBy != nil && *ann.CreatedBy == userID {
		return true
	}
	return false
}

func removeAnnouncementFile(uploadDir string, relPath *string) {
	if relPath == nil || strings.TrimSpace(*relPath) == "" {
		return
	}
	normalized := filepath.ToSlash(strings.TrimSpace(*relPath))
	if strings.Contains(normalized, "..") || !strings.HasPrefix(normalized, "announcements/") {
		return
	}
	target := filepath.Join(uploadDir, "announcements", filepath.Base(normalized))
	_ = os.Remove(target)
}

func formatAnnouncementTelegramMessage(a *models.Announcement) string {
	var header string
	switch a.Priority {
	case models.AnnouncementPriorityUrgent:
		header = "🚨 <b>[ด่วนมาก] ประกาศจากระบบ CPMS</b>"
	case models.AnnouncementPriorityImportant:
		header = "⚠️ <b>[สำคัญ] ประกาศจากระบบ CPMS</b>"
	default:
		header = "📢 <b>ประกาศประชาสัมพันธ์จากระบบ CPMS</b>"
	}

	var b strings.Builder
	b.WriteString(header)
	b.WriteString("\n\n📌 <b>")
	b.WriteString(html.EscapeString(a.Title))
	b.WriteString("</b>")

	if a.Content != nil && strings.TrimSpace(*a.Content) != "" {
		snippet := strings.TrimSpace(*a.Content)
		runes := []rune(snippet)
		if len(runes) > announcementTelegramMaxChars {
			snippet = string(runes[:announcementTelegramMaxChars]) + "..."
		}
		b.WriteString("\n\n")
		b.WriteString(html.EscapeString(snippet))
	}

	var meta []string
	switch a.TargetRole {
	case models.AnnouncementTargetStudent:
		meta = append(meta, "นักเรียน")
	case models.AnnouncementTargetTeacher:
		meta = append(meta, "ครูผู้สอน")
	default:
		meta = append(meta, "ทุกคน")
	}
	if a.TargetRoom != nil && strings.TrimSpace(*a.TargetRoom) != "" {
		meta = append(meta, "ห้อง ม."+html.EscapeString(strings.TrimSpace(*a.TargetRoom)))
	}
	if a.AcademicYear != nil && strings.TrimSpace(*a.AcademicYear) != "" {
		meta = append(meta, "ปีการศึกษา "+html.EscapeString(strings.TrimSpace(*a.AcademicYear)))
	}
	if len(meta) > 0 {
		b.WriteString("\n\n👥 กลุ่มเป้าหมาย: ")
		b.WriteString(strings.Join(meta, " | "))
	}

	if a.LinkURL != nil && strings.TrimSpace(*a.LinkURL) != "" {
		b.WriteString("\n🔗 ")
		b.WriteString(html.EscapeString(strings.TrimSpace(*a.LinkURL)))
	}

	return b.String()
}

// ----------------------------------------------------
// PUBLIC ANNOUNCEMENTS (Login Page)
// ----------------------------------------------------

func (anc *AnnouncementController) ListPublicAnnouncements(c *fiber.Ctx) error {
	limit, err := strconv.Atoi(c.Query("limit", "10"))
	if err != nil || limit <= 0 {
		limit = 10
	}
	if limit > 20 {
		limit = 20
	}

	now := time.Now()
	var announcements []models.Announcement
	if err := anc.db.
		Preload("Creator", func(db *gorm.DB) *gorm.DB {
			return db.Select("id, full_name, role")
		}).
		Where("is_active = true AND is_public = true AND target_role = ? AND (target_room IS NULL OR target_room = '') AND (publish_at IS NULL OR publish_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)", models.AnnouncementTargetAll, now, now).
		Order(announcementOrderSQL).
		Limit(limit).
		Find(&announcements).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถโหลดประกาศสาธารณะได้"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    announcements,
	})
}

// ----------------------------------------------------
// AUTHENTICATED ANNOUNCEMENTS (Feed & Manage)
// ----------------------------------------------------

func (anc *AnnouncementController) ListAnnouncements(c *fiber.Ctx) error {
	userID, _ := c.Locals("userID").(uuid.UUID)
	userRole, _ := c.Locals("userRole").(models.UserRole)
	scope := strings.ToLower(strings.TrimSpace(c.Query("scope")))
	now := time.Now()

	query := anc.db.Model(&models.Announcement{}).
		Preload("Creator", func(db *gorm.DB) *gorm.DB {
			return db.Select("id, full_name, role, avatar_path")
		})

	isManageScope := scope == "manage" && (userRole == models.RoleAdmin || userRole == models.RoleTeacher)

	if isManageScope {
		if userRole == models.RoleTeacher {
			if c.Query("mine") == "true" {
				query = query.Where("created_by = ?", userID)
			} else {
				query = query.Where(
					"created_by = ? OR (is_active = true AND (publish_at IS NULL OR publish_at <= ?) AND (expires_at IS NULL OR expires_at >= ?) AND target_role IN (?, ?))",
					userID, now, now, models.AnnouncementTargetAll, models.AnnouncementTargetTeacher,
				)
			}
		}

		switch strings.ToLower(strings.TrimSpace(c.Query("status"))) {
		case "active":
			query = query.Where("is_active = true AND (publish_at IS NULL OR publish_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)", now, now)
		case "draft":
			query = query.Where("is_active = false")
		case "scheduled":
			query = query.Where("is_active = true AND publish_at IS NOT NULL AND publish_at > ?", now)
		case "expired":
			query = query.Where("is_active = true AND expires_at IS NOT NULL AND expires_at < ?", now)
		}

		if targetRole := strings.ToUpper(strings.TrimSpace(c.Query("target_role"))); targetRole != "" && targetRole != "ALL_FILTER" {
			query = query.Where("target_role = ?", targetRole)
		}
	} else {
		// Reader feed: only currently active & within schedule window
		query = query.Where("is_active = true AND (publish_at IS NULL OR publish_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)", now, now)

		switch userRole {
		case models.RoleStudent:
			var student models.User
			_ = anc.db.Select("room, academic_year").Where("id = ?", userID).First(&student).Error
			room := ""
			if student.Room != nil {
				room = strings.TrimSpace(*student.Room)
			}
			year := ""
			if student.AcademicYear != nil {
				year = strings.TrimSpace(*student.AcademicYear)
			}

			query = query.Where("target_role IN (?, ?)", models.AnnouncementTargetAll, models.AnnouncementTargetStudent)
			if room != "" {
				query = query.Where("(target_room IS NULL OR target_room = '' OR target_room = ?)", room)
			} else {
				query = query.Where("(target_room IS NULL OR target_room = '')")
			}
			if year != "" {
				query = query.Where("(academic_year IS NULL OR academic_year = '' OR academic_year = ?)", year)
			} else {
				query = query.Where("(academic_year IS NULL OR academic_year = '')")
			}
		case models.RoleTeacher:
			query = query.Where("target_role IN (?, ?) OR created_by = ?", models.AnnouncementTargetAll, models.AnnouncementTargetTeacher, userID)
		}

		if c.Query("popup_only") == "true" {
			query = query.Where("(is_pinned = true OR priority = ?)", models.AnnouncementPriorityUrgent)
		}
	}

	if priority := strings.ToUpper(strings.TrimSpace(c.Query("priority"))); priority != "" && priority != "ALL" {
		query = query.Where("priority = ?", priority)
	}

	if search := strings.TrimSpace(c.Query("search")); search != "" {
		likePattern := "%" + search + "%"
		query = query.Where("(title ILIKE ? OR COALESCE(content, '') ILIKE ?)", likePattern, likePattern)
	}

	query = query.Order(announcementOrderSQL)

	if limitStr := strings.TrimSpace(c.Query("limit")); limitStr != "" {
		if limit, err := strconv.Atoi(limitStr); err == nil && limit > 0 {
			if limit > 100 {
				limit = 100
			}
			query = query.Limit(limit)
		}
	}

	var announcements []models.Announcement
	if err := query.Find(&announcements).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถโหลดรายการประกาศได้"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    announcements,
	})
}

// ----------------------------------------------------
// CREATE / UPDATE / TOGGLE / DELETE (Admin & Teacher)
// ----------------------------------------------------

func (anc *AnnouncementController) CreateAnnouncement(c *fiber.Ctx) error {
	userID, _ := c.Locals("userID").(uuid.UUID)
	userRole, _ := c.Locals("userRole").(models.UserRole)

	var req AnnouncementPayload
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "ข้อมูลคำขอไม่ถูกต้อง"})
	}

	validated, err := validateAnnouncementPayload(&req)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": err.Error()})
	}

	now := time.Now()
	announcement := models.Announcement{
		Title:          validated.Title,
		Content:        validated.Content,
		Priority:       validated.Priority,
		TargetRole:     validated.TargetRole,
		TargetRoom:     validated.TargetRoom,
		AcademicYear:   validated.AcademicYear,
		IsPinned:       validated.IsPinned,
		IsActive:       validated.IsActive,
		IsPublic:       validated.IsPublic,
		AttachmentPath: validated.AttachmentPath,
		AttachmentName: validated.AttachmentName,
		LinkURL:        validated.LinkURL,
		LinkLabel:      validated.LinkLabel,
		PublishAt:      validated.PublishAt,
		ExpiresAt:      validated.ExpiresAt,
		CreatedBy:      &userID,
		CreatedAt:      now,
		UpdatedAt:      now,
	}

	if err := anc.db.Create(&announcement).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถสร้างประกาศได้"})
	}

	_ = anc.db.Preload("Creator", func(db *gorm.DB) *gorm.DB {
		return db.Select("id, full_name, role, avatar_path")
	}).Where("id = ?", announcement.ID).First(&announcement).Error

	services.LogActivity(anc.db, &userID, string(userRole), "CREATE_ANNOUNCEMENT", fmt.Sprintf("สร้างประกาศ: %s", announcement.Title), c.IP())

	if req.NotifyTelegram && announcement.IsActive && anc.telegram != nil {
		anc.telegram.SendAsync(formatAnnouncementTelegramMessage(&announcement))
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"success": true,
		"message": "สร้างประกาศเรียบร้อยแล้ว",
		"data":    announcement,
	})
}

func (anc *AnnouncementController) UpdateAnnouncement(c *fiber.Ctx) error {
	userID, _ := c.Locals("userID").(uuid.UUID)
	userRole, _ := c.Locals("userRole").(models.UserRole)

	announcementID, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "รหัสประกาศไม่ถูกต้อง"})
	}

	var existing models.Announcement
	if err := anc.db.Where("id = ?", announcementID).First(&existing).Error; err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"success": false, "message": "ไม่พบประกาศที่ต้องการแก้ไข"})
	}

	if !canManageAnnouncement(userRole, userID, &existing) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"success": false, "message": "คุณไม่มีสิทธิ์แก้ไขประกาศนี้"})
	}

	var req AnnouncementPayload
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "ข้อมูลคำขอไม่ถูกต้อง"})
	}

	validated, err := validateAnnouncementPayload(&req)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": err.Error()})
	}

	oldAttachment := existing.AttachmentPath
	newAttachment := validated.AttachmentPath
	attachmentChanged := (oldAttachment == nil) != (newAttachment == nil) ||
		(oldAttachment != nil && newAttachment != nil && *oldAttachment != *newAttachment)

	existing.Title = validated.Title
	existing.Content = validated.Content
	existing.Priority = validated.Priority
	existing.TargetRole = validated.TargetRole
	existing.TargetRoom = validated.TargetRoom
	existing.AcademicYear = validated.AcademicYear
	existing.IsPinned = validated.IsPinned
	existing.IsActive = validated.IsActive
	existing.IsPublic = validated.IsPublic
	existing.AttachmentPath = validated.AttachmentPath
	existing.AttachmentName = validated.AttachmentName
	existing.LinkURL = validated.LinkURL
	existing.LinkLabel = validated.LinkLabel
	existing.PublishAt = validated.PublishAt
	existing.ExpiresAt = validated.ExpiresAt
	existing.UpdatedAt = time.Now()

	if err := anc.db.Save(&existing).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถแก้ไขประกาศได้"})
	}

	if attachmentChanged && oldAttachment != nil && anc.cfg != nil {
		removeAnnouncementFile(anc.cfg.UploadDir, oldAttachment)
	}

	_ = anc.db.Preload("Creator", func(db *gorm.DB) *gorm.DB {
		return db.Select("id, full_name, role, avatar_path")
	}).Where("id = ?", existing.ID).First(&existing).Error

	services.LogActivity(anc.db, &userID, string(userRole), "UPDATE_ANNOUNCEMENT", fmt.Sprintf("แก้ไขประกาศ: %s", existing.Title), c.IP())

	if req.NotifyTelegram && existing.IsActive && anc.telegram != nil {
		anc.telegram.SendAsync(formatAnnouncementTelegramMessage(&existing))
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "บันทึกการแก้ไขประกาศเรียบร้อยแล้ว",
		"data":    existing,
	})
}

func (anc *AnnouncementController) TogglePinAnnouncement(c *fiber.Ctx) error {
	userID, _ := c.Locals("userID").(uuid.UUID)
	userRole, _ := c.Locals("userRole").(models.UserRole)

	announcementID, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "รหัสประกาศไม่ถูกต้อง"})
	}

	var existing models.Announcement
	if err := anc.db.Where("id = ?", announcementID).First(&existing).Error; err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"success": false, "message": "ไม่พบประกาศ"})
	}

	if !canManageAnnouncement(userRole, userID, &existing) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"success": false, "message": "คุณไม่มีสิทธิ์จัดการประกาศนี้"})
	}

	var body struct {
		IsPinned *bool `json:"is_pinned"`
	}
	_ = c.BodyParser(&body)
	if body.IsPinned != nil {
		existing.IsPinned = *body.IsPinned
	} else {
		existing.IsPinned = !existing.IsPinned
	}
	existing.UpdatedAt = time.Now()

	if err := anc.db.Model(&existing).Updates(map[string]interface{}{
		"is_pinned":  existing.IsPinned,
		"updated_at": existing.UpdatedAt,
	}).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถอัปเดตสถานะปักหมุดได้"})
	}

	services.LogActivity(anc.db, &userID, string(userRole), "UPDATE_ANNOUNCEMENT", fmt.Sprintf("สลับสถานะปักหมุดประกาศ: %s (%v)", existing.Title, existing.IsPinned), c.IP())

	return c.JSON(fiber.Map{
		"success": true,
		"message": "อัปเดตสถานะปักหมุดเรียบร้อยแล้ว",
		"data":    existing,
	})
}

func (anc *AnnouncementController) ToggleStatusAnnouncement(c *fiber.Ctx) error {
	userID, _ := c.Locals("userID").(uuid.UUID)
	userRole, _ := c.Locals("userRole").(models.UserRole)

	announcementID, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "รหัสประกาศไม่ถูกต้อง"})
	}

	var existing models.Announcement
	if err := anc.db.Where("id = ?", announcementID).First(&existing).Error; err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"success": false, "message": "ไม่พบประกาศ"})
	}

	if !canManageAnnouncement(userRole, userID, &existing) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"success": false, "message": "คุณไม่มีสิทธิ์จัดการประกาศนี้"})
	}

	var body struct {
		IsActive *bool `json:"is_active"`
	}
	_ = c.BodyParser(&body)
	if body.IsActive != nil {
		existing.IsActive = *body.IsActive
	} else {
		existing.IsActive = !existing.IsActive
	}
	existing.UpdatedAt = time.Now()

	if err := anc.db.Model(&existing).Updates(map[string]interface{}{
		"is_active":  existing.IsActive,
		"updated_at": existing.UpdatedAt,
	}).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถอัปเดตสถานะเผยแพร่ได้"})
	}

	services.LogActivity(anc.db, &userID, string(userRole), "UPDATE_ANNOUNCEMENT", fmt.Sprintf("สลับสถานะเผยแพร่ประกาศ: %s (%v)", existing.Title, existing.IsActive), c.IP())

	return c.JSON(fiber.Map{
		"success": true,
		"message": "อัปเดตสถานะเผยแพร่เรียบร้อยแล้ว",
		"data":    existing,
	})
}

func (anc *AnnouncementController) DeleteAnnouncement(c *fiber.Ctx) error {
	userID, _ := c.Locals("userID").(uuid.UUID)
	userRole, _ := c.Locals("userRole").(models.UserRole)

	idParam := c.Params("id")
	announcementID, err := uuid.Parse(idParam)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "รหัสประกาศไม่ถูกต้อง"})
	}

	var existing models.Announcement
	if err := anc.db.Where("id = ?", announcementID).First(&existing).Error; err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"success": false, "message": "ไม่พบประกาศที่ต้องการลบ"})
	}

	if !canManageAnnouncement(userRole, userID, &existing) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"success": false, "message": "คุณไม่มีสิทธิ์ลบประกาศนี้"})
	}

	if err := anc.db.Delete(&existing).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถลบประกาศได้"})
	}

	if anc.cfg != nil {
		removeAnnouncementFile(anc.cfg.UploadDir, existing.AttachmentPath)
	}

	services.LogActivity(anc.db, &userID, string(userRole), "DELETE_ANNOUNCEMENT", fmt.Sprintf("ลบประกาศ: %s", existing.Title), c.IP())

	return c.JSON(fiber.Map{
		"success": true,
		"message": "ลบประกาศเรียบร้อยแล้ว",
	})
}

// ----------------------------------------------------
// UPLOAD ATTACHMENT (Image Poster / Document <= 10MB)
// ----------------------------------------------------

func (anc *AnnouncementController) UploadAttachment(c *fiber.Ctx) error {
	file, err := c.FormFile("file")
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "กรุณาเลือกไฟล์ที่ต้องการอัปโหลด"})
	}

	if file.Size > announcementMaxAttachmentSz {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "ขนาดไฟล์แนบต้องไม่เกิน 10 MB"})
	}

	ext := strings.ToLower(filepath.Ext(file.Filename))
	if !allowedAnnouncementExts[ext] {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "รองรับเฉพาะไฟล์ JPG, PNG, WebP, PDF, Word, Excel และ PowerPoint เท่านั้น"})
	}

	// Verify file magic bytes for images and PDF
	f, err := file.Open()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถอ่านไฟล์อัปโหลดได้"})
	}
	header := make([]byte, 512)
	n, readErr := f.Read(header)
	_ = f.Close()
	if readErr != nil && readErr != io.EOF {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถตรวจสอบไฟล์อัปโหลดได้"})
	}
	detectedType := http.DetectContentType(header[:n])
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp":
		if !strings.HasPrefix(detectedType, "image/") {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "เนื้อหาไฟล์ไม่ตรงกับประเภทรูปภาพ"})
		}
	case ".pdf":
		if detectedType != "application/pdf" {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"success": false, "message": "เนื้อหาไฟล์ไม่ตรงกับประเภท PDF"})
		}
	}

	targetDir := filepath.Join(anc.cfg.UploadDir, "announcements")
	if err := os.MkdirAll(targetDir, os.ModePerm); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถสร้างโฟลเดอร์จัดเก็บไฟล์ได้"})
	}

	cleanFileName := fmt.Sprintf("ann_%s%s", uuid.NewString(), ext)
	targetPath := filepath.Join(targetDir, cleanFileName)
	if err := c.SaveFile(file, targetPath); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"success": false, "message": "ไม่สามารถบันทึกไฟล์ได้"})
	}

	relPath := filepath.ToSlash(filepath.Join("announcements", cleanFileName))
	originalName := filepath.Base(file.Filename)

	return c.JSON(fiber.Map{
		"success":         true,
		"attachment_path": relPath,
		"attachment_name": originalName,
		"url":             "/api/files/download?path=" + relPath,
	})
}
