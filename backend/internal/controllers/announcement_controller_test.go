package controllers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"tunorth-cpms-backend/internal/models"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

func TestValidateAnnouncementPayload(t *testing.T) {
	t.Run("requires title", func(t *testing.T) {
		_, err := validateAnnouncementPayload(&AnnouncementPayload{Title: "   "})
		if err == nil {
			t.Fatalf("expected error for empty title")
		}
	})

	t.Run("rejects invalid priority", func(t *testing.T) {
		_, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:    "ทดสอบ",
			Priority: "CRITICAL",
		})
		if err == nil {
			t.Fatalf("expected error for invalid priority")
		}
	})

	t.Run("rejects invalid target_role", func(t *testing.T) {
		_, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:      "ทดสอบ",
			TargetRole: "PARENT",
		})
		if err == nil {
			t.Fatalf("expected error for invalid target_role")
		}
	})

	t.Run("rejects javascript link URL", func(t *testing.T) {
		_, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:   "ทดสอบ",
			LinkURL: strPtr("javascript:alert(1)"),
		})
		if err == nil {
			t.Fatalf("expected error for javascript link URL")
		}
	})

	t.Run("accepts valid https link URL and normalizes defaults", func(t *testing.T) {
		got, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:    "  กำหนดส่งบทที่ 1  ",
			LinkURL:  strPtr("  https://tn.ac.th/cpms  "),
			IsPublic: true,
		})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got.Title != "กำหนดส่งบทที่ 1" {
			t.Fatalf("unexpected title: %q", got.Title)
		}
		if got.Priority != models.AnnouncementPriorityNormal {
			t.Fatalf("expected NORMAL default priority, got %s", got.Priority)
		}
		if got.TargetRole != models.AnnouncementTargetAll {
			t.Fatalf("expected ALL default target_role, got %s", got.TargetRole)
		}
		if !got.IsActive {
			t.Fatalf("expected IsActive default true")
		}
		if !got.IsPublic {
			t.Fatalf("expected IsPublic=true for ALL target without room")
		}
		if got.LinkURL == nil || *got.LinkURL != "https://tn.ac.th/cpms" {
			t.Fatalf("unexpected LinkURL: %v", got.LinkURL)
		}
	})

	t.Run("forces is_public false when targeted to STUDENT or specific room", func(t *testing.T) {
		got1, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:      "เฉพาะนักเรียน",
			TargetRole: "STUDENT",
			IsPublic:   true,
		})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got1.IsPublic {
			t.Fatalf("expected is_public forced false for STUDENT role")
		}

		got2, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:      "เฉพาะห้อง 6.1",
			TargetRole: "ALL",
			TargetRoom: strPtr("6.1"),
			IsPublic:   true,
		})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got2.IsPublic {
			t.Fatalf("expected is_public forced false when target_room is set")
		}
	})

	t.Run("rejects expires_at before or equal to publish_at", func(t *testing.T) {
		_, err := validateAnnouncementPayload(&AnnouncementPayload{
			Title:     "ทดสอบเวลา",
			PublishAt: strPtr("2026-12-31T10:00"),
			ExpiresAt: strPtr("2026-12-31T09:00"),
		})
		if err == nil {
			t.Fatalf("expected error when expires_at is before publish_at")
		}
	})

	t.Run("rejects attachment path traversal", func(t *testing.T) {
		for _, bad := range []string{"../secret.pdf", "announcements/../secret.pdf", "branding/logo.png", `announcements\a.png`} {
			_, err := validateAnnouncementPayload(&AnnouncementPayload{
				Title:          "ทดสอบไฟล์",
				AttachmentPath: strPtr(bad),
			})
			if err == nil {
				t.Fatalf("expected error for invalid attachment path %q", bad)
			}
		}
	})
}

func TestCanManageAnnouncement(t *testing.T) {
	adminID := uuid.New()
	teacherA := uuid.New()
	teacherB := uuid.New()
	studentID := uuid.New()

	annByTeacherA := &models.Announcement{CreatedBy: &teacherA}
	annByAdmin := &models.Announcement{CreatedBy: &adminID}

	if !canManageAnnouncement(models.RoleAdmin, adminID, annByTeacherA) {
		t.Fatalf("admin should manage any announcement")
	}
	if !canManageAnnouncement(models.RoleTeacher, teacherA, annByTeacherA) {
		t.Fatalf("teacher should manage own announcement")
	}
	if canManageAnnouncement(models.RoleTeacher, teacherB, annByTeacherA) {
		t.Fatalf("teacher should not manage another teacher's announcement")
	}
	if canManageAnnouncement(models.RoleTeacher, teacherA, annByAdmin) {
		t.Fatalf("teacher should not manage admin's announcement")
	}
	if canManageAnnouncement(models.RoleStudent, studentID, annByTeacherA) {
		t.Fatalf("student should not manage announcements")
	}
}

func TestFormatAnnouncementTelegramMessageEscapesHTML(t *testing.T) {
	content := "รายละเอียด <b>สำคัญ</b> & <script>alert(1)</script>"
	room := "6.1<x>"
	link := "https://example.com/?a=1&b=2"
	ann := &models.Announcement{
		Title:      "หัวข้อ <script>bad()</script>",
		Content:    &content,
		Priority:   models.AnnouncementPriorityUrgent,
		TargetRole: models.AnnouncementTargetStudent,
		TargetRoom: &room,
		LinkURL:    &link,
	}

	msg := formatAnnouncementTelegramMessage(ann)
	if strings.Contains(msg, "<script>") {
		t.Fatalf("expected HTML script tags to be escaped, got: %s", msg)
	}
	if !strings.Contains(msg, "&lt;script&gt;bad()&lt;/script&gt;") {
		t.Fatalf("expected escaped title in telegram message, got: %s", msg)
	}
	if !strings.Contains(msg, "[ด่วนมาก]") {
		t.Fatalf("expected urgent prefix in telegram message, got: %s", msg)
	}
}

func TestCreateAnnouncementHTTPValidation(t *testing.T) {
	app := fiber.New()
	ctrl := NewAnnouncementController(nil, nil, nil)
	app.Post("/announcements", func(c *fiber.Ctx) error {
		c.Locals("userID", uuid.New())
		c.Locals("userRole", models.RoleAdmin)
		return ctrl.CreateAnnouncement(c)
	})

	cases := []struct {
		name string
		body string
	}{
		{"missing title", `{"title":"","priority":"NORMAL"}`},
		{"invalid URL", `{"title":"Hello","link_url":"javascript:alert(1)"}`},
		{"invalid schedule", `{"title":"Hello","publish_at":"2026-12-30T12:00","expires_at":"2026-12-29T12:00"}`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/announcements", bytes.NewBufferString(tc.body))
			req.Header.Set("Content-Type", "application/json")
			resp, err := app.Test(req)
			if err != nil {
				t.Fatalf("app.Test failed: %v", err)
			}
			if resp.StatusCode != http.StatusBadRequest {
				t.Fatalf("expected 400, got %d", resp.StatusCode)
			}
			var decoded map[string]interface{}
			if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
				t.Fatalf("decode failed: %v", err)
			}
			if decoded["success"] != false {
				t.Fatalf("expected success=false, got %v", decoded["success"])
			}
		})
	}
}
