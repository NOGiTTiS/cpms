package models

import (
	"time"

	"github.com/google/uuid"
)

type AnnouncementPriority string

const (
	AnnouncementPriorityNormal    AnnouncementPriority = "NORMAL"
	AnnouncementPriorityImportant AnnouncementPriority = "IMPORTANT"
	AnnouncementPriorityUrgent    AnnouncementPriority = "URGENT"
)

type AnnouncementTargetRole string

const (
	AnnouncementTargetAll     AnnouncementTargetRole = "ALL"
	AnnouncementTargetStudent AnnouncementTargetRole = "STUDENT"
	AnnouncementTargetTeacher AnnouncementTargetRole = "TEACHER"
)

type Announcement struct {
	ID             uuid.UUID              `gorm:"type:uuid;primaryKey;default:gen_random_uuid()" json:"id"`
	Title          string                 `gorm:"type:varchar(300);not null" json:"title"`
	Content        *string                `gorm:"type:text" json:"content,omitempty"`
	Priority       AnnouncementPriority   `gorm:"type:varchar(20);not null;default:'NORMAL';index" json:"priority"`
	TargetRole     AnnouncementTargetRole `gorm:"type:varchar(20);not null;default:'ALL';index" json:"target_role"`
	TargetRoom     *string                `gorm:"type:varchar(50)" json:"target_room,omitempty"`
	AcademicYear   *string                `gorm:"type:varchar(20);index" json:"academic_year,omitempty"`
	IsPinned       bool                   `gorm:"type:boolean;not null;default:false" json:"is_pinned"`
	IsActive       bool                   `gorm:"type:boolean;not null;default:true;index" json:"is_active"`
	IsPublic       bool                   `gorm:"type:boolean;not null;default:false;index" json:"is_public"`
	AttachmentPath *string                `gorm:"type:text" json:"attachment_path,omitempty"`
	AttachmentName *string                `gorm:"type:varchar(255)" json:"attachment_name,omitempty"`
	LinkURL        *string                `gorm:"type:text" json:"link_url,omitempty"`
	LinkLabel      *string                `gorm:"type:varchar(150)" json:"link_label,omitempty"`
	PublishAt      *time.Time             `gorm:"type:timestamptz" json:"publish_at,omitempty"`
	ExpiresAt      *time.Time             `gorm:"type:timestamptz" json:"expires_at,omitempty"`
	CreatedBy      *uuid.UUID             `gorm:"type:uuid;index" json:"created_by,omitempty"`
	CreatedAt      time.Time              `gorm:"type:timestamptz;default:CURRENT_TIMESTAMP" json:"created_at"`
	UpdatedAt      time.Time              `gorm:"type:timestamptz;default:CURRENT_TIMESTAMP" json:"updated_at"`

	Creator *User `gorm:"foreignKey:CreatedBy;constraint:OnDelete:SET NULL" json:"creator,omitempty"`
}

func (Announcement) TableName() string {
	return "announcements"
}
