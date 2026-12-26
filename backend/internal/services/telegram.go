package services

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"tunorth-cpms-backend/internal/config"
	"tunorth-cpms-backend/internal/models"

	"gorm.io/gorm"
)

type TelegramService struct {
	db  *gorm.DB
	cfg *config.Config
}

var telegramClient = &http.Client{Timeout: 10 * time.Second}

func NewTelegramService(db *gorm.DB, cfg *config.Config) *TelegramService {
	return &TelegramService{db: db, cfg: cfg}
}

func isTelegramEnabledValue(val string) bool {
	switch strings.ToLower(strings.TrimSpace(val)) {
	case "true", "1", "on":
		return true
	default:
		return false
	}
}

func resolveTelegramCredentials(
	enabledFound bool, enabledVal string,
	botTokenFound bool, botTokenVal string,
	legacyTokenFound bool, legacyTokenVal string,
	chatFound bool, chatVal string,
	envToken string, envChatID string,
) (token, chatID string, enabled bool) {
	enabled = enabledFound && isTelegramEnabledValue(enabledVal)

	if botTokenFound {
		token = strings.TrimSpace(botTokenVal)
	} else if legacyTokenFound && strings.TrimSpace(legacyTokenVal) != "" {
		token = strings.TrimSpace(legacyTokenVal)
	} else {
		token = strings.TrimSpace(envToken)
	}

	if chatFound {
		chatID = strings.TrimSpace(chatVal)
	} else {
		chatID = strings.TrimSpace(envChatID)
	}

	return token, chatID, enabled
}

func (s *TelegramService) GetTelegramCredentials() (token, chatID string, enabled bool) {
	var enabledSetting, botTokenSetting, legacyTokenSetting, chatSetting models.SystemSetting
	enabledFound := s.db.Where("key = ?", "telegram_bot_enabled").First(&enabledSetting).Error == nil
	botTokenFound := s.db.Where("key = ?", "telegram_bot_token").First(&botTokenSetting).Error == nil
	legacyTokenFound := s.db.Where("key = ?", "telegram_api_token").First(&legacyTokenSetting).Error == nil
	chatFound := s.db.Where("key = ?", "telegram_chat_id").First(&chatSetting).Error == nil

	var envToken, envChatID string
	if s.cfg != nil {
		envToken = s.cfg.TelegramBotToken
		envChatID = s.cfg.TelegramChatID
	}

	return resolveTelegramCredentials(
		enabledFound, enabledSetting.Value,
		botTokenFound, botTokenSetting.Value,
		legacyTokenFound, legacyTokenSetting.Value,
		chatFound, chatSetting.Value,
		envToken, envChatID,
	)
}

func (s *TelegramService) SendAsync(message string) {
	go func(msg string) {
		token, chatID, enabled := s.GetTelegramCredentials()
		if !enabled || token == "" || chatID == "" {
			return
		}

		err := SendTelegramRaw(token, chatID, msg)
		if err != nil {
			log.Printf("[Telegram Notification Error]: %v\n", err)
		}
	}(message)
}

func SendTelegramRaw(token, chatID, message string) error {
	if token == "" || chatID == "" {
		return fmt.Errorf("bot token or chat ID is empty")
	}

	url := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", token)
	payload := map[string]string{
		"chat_id":    chatID,
		"text":       message,
		"parse_mode": "HTML",
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	resp, err := telegramClient.Post(url, "application/json", bytes.NewBuffer(body))
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return fmt.Errorf("telegram API returned status code %d", resp.StatusCode)
	}

	return nil
}
