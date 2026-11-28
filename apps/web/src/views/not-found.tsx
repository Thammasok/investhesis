import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

export function Component() {
  const { t } = useTranslation()
  useEffect(() => {
    document.title = `${t('notFound.title')} · ${t('appName')}`
  }, [t])
  return (
    <section className="space-y-4">
      <h1 className="font-heading text-2xl font-semibold">{t('notFound.title')}</h1>
      <p className="text-muted-foreground">{t('notFound.body')}</p>
      <Button asChild>
        <Link to="/stocks">{t('notFound.goToStocks')}</Link>
      </Button>
    </section>
  )
}
