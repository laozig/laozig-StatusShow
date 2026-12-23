// 用于生成默认配置文件 config.json
import nodegetTheme from '../nodeget-theme.json' with { type: 'json' }

export const defaultSiteTokens = [
  {
    name: 'laozig',
    backend_url: 'wss://your-backend.example.com',
    token: 'YOUR_TOKEN_HERE',
  },
]

export function buildDefaultConfig() {
  const userPreferencesForm = nodegetTheme.user_preferences_form
  const defaultUserpreferences = {}
  if (userPreferencesForm) {
    userPreferencesForm.items.forEach(item => {
      if (item.default !== undefined) {
        defaultUserpreferences[item.key] = item.default
      }
    })
  }
  return {
    user_preferences: defaultUserpreferences,
    site_tokens: defaultSiteTokens,
  }
}
