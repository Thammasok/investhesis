import { useTranslation } from 'react-i18next'
import { LanguageSwitch } from '@/components/language-switch'
import { PageHeader } from '@/components/page-header'
import { ColorSchemeToggle } from '@/features/settings/color-scheme-toggle'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** `/settings/preferences`: the language and theme, saved to the account as from the account menu. */
export function Component() {
  const { t } = useTranslation('common')
  return (
    <section className="space-y-6">
      <PageHeader title={t('preferences.title')} description={t('preferences.lead')} />
      <div className="max-w-3xl space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t('language.label')}</CardTitle>
            <CardDescription>{t('preferences.languageHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            <LanguageSwitch />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('theme.label')}</CardTitle>
            <CardDescription>{t('preferences.themeHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ColorSchemeToggle />
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
