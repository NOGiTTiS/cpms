package services

import "testing"

func TestIsTelegramEnabledValue(t *testing.T) {
	cases := []struct {
		input string
		want  bool
	}{
		{"true", true},
		{"TRUE", true},
		{" true ", true},
		{"1", true},
		{"on", true},
		{"ON", true},
		{"false", false},
		{"FALSE", false},
		{"  false  ", false},
		{"0", false},
		{"off", false},
		{"", false},
		{"yes", false},
	}

	for _, tc := range cases {
		if got := isTelegramEnabledValue(tc.input); got != tc.want {
			t.Errorf("isTelegramEnabledValue(%q) = %v, want %v", tc.input, got, tc.want)
		}
	}
}

func TestResolveTelegramCredentials(t *testing.T) {
	t.Run("disabled in DB with valid DB token and chatID stays disabled", func(t *testing.T) {
		tok, ch, enabled := resolveTelegramCredentials(
			true, "false",
			true, "db-token",
			true, "legacy-token",
			true, "123456",
			"env-token", "env-chat",
		)
		if enabled {
			t.Fatalf("expected enabled=false when telegram_bot_enabled=false")
		}
		if tok != "db-token" || ch != "123456" {
			t.Fatalf("unexpected credentials: token=%q chatID=%q", tok, ch)
		}
	})

	t.Run("disabled in DB with valid env token and chatID stays disabled", func(t *testing.T) {
		tok, ch, enabled := resolveTelegramCredentials(
			true, "false",
			false, "",
			false, "",
			false, "",
			"env-token", "env-chat",
		)
		if enabled {
			t.Fatalf("expected enabled=false when telegram_bot_enabled=false even with env vars")
		}
		if tok != "env-token" || ch != "env-chat" {
			t.Fatalf("unexpected credentials: token=%q chatID=%q", tok, ch)
		}
	})

	t.Run("missing enabled setting stays disabled even with valid credentials", func(t *testing.T) {
		_, _, enabled := resolveTelegramCredentials(
			false, "",
			true, "db-token",
			false, "",
			true, "123456",
			"env-token", "env-chat",
		)
		if enabled {
			t.Fatalf("expected enabled=false when telegram_bot_enabled row is missing")
		}
	})

	t.Run("enabled true and 1 return enabled=true", func(t *testing.T) {
		for _, val := range []string{"true", "1", "on"} {
			tok, ch, enabled := resolveTelegramCredentials(
				true, val,
				true, "  bot-tok  ",
				false, "",
				true, "  -100123  ",
				"", "",
			)
			if !enabled {
				t.Fatalf("expected enabled=true for %q", val)
			}
			if tok != "bot-tok" || ch != "-100123" {
				t.Fatalf("expected trimmed values, got token=%q chatID=%q", tok, ch)
			}
		}
	})

	t.Run("explicit empty bot token does not resurrect legacy or env token", func(t *testing.T) {
		tok, ch, enabled := resolveTelegramCredentials(
			true, "true",
			true, "   ",
			true, "legacy-tok",
			true, "",
			"env-tok", "env-chat",
		)
		if !enabled {
			t.Fatalf("expected enabled=true")
		}
		if tok != "" {
			t.Fatalf("expected empty token after explicit clear, got %q", tok)
		}
		if ch != "" {
			t.Fatalf("expected empty chatID after explicit clear, got %q", ch)
		}
	})

	t.Run("absent bot token falls back to legacy token", func(t *testing.T) {
		tok, ch, enabled := resolveTelegramCredentials(
			true, "true",
			false, "",
			true, "legacy-tok",
			true, "999",
			"env-tok", "env-chat",
		)
		if !enabled || tok != "legacy-tok" || ch != "999" {
			t.Fatalf("unexpected result: token=%q chatID=%q enabled=%v", tok, ch, enabled)
		}
	})
}
