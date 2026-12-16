import {
  CURRENCY_BY_MARKET,
  EXCHANGES_BY_MARKET,
  INDEXES_BY_MARKET,
  LENS_VALUES,
  type Market,
} from '@investhesis/domain'
import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PortfolioOption } from '@/features/transactions/components/portfolio-option'
import { useLanguageKey } from '@/features/transactions/components/use-language-key'
import { issueText, PortfolioProblem } from '@/features/transactions/components/portfolio-problem'
import { SetCurrencyDialog } from '@/features/transactions/components/set-currency-dialog'
import type { PortfolioChoice } from '@/features/transactions/types'
import { serverMessageText } from '@/i18n/messages'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import type { StockFormResult } from '../stocks-data'
import {
  checkValues,
  costCurrencyOf,
  createBody,
  defaultCycle,
  emptyValues,
  firstBuyInput,
  firstInvalid,
  localToday,
  patchBody,
  splitServerErrors,
  valuesFromStock,
  type ChainErrors,
  type FieldErrors,
  type FieldName,
  type FormValues,
} from '../stock-form-model'
import { MESSAGES } from '@investhesis/domain'
import { amountText } from '@/features/cash/cash-model'
import { usePortfolioCash, type CashReader } from '@/features/cash/use-portfolio-cash'
import { shortText } from '@/features/cash/cash-data'
import { checkDeposit, depositNeed, depositText } from '../first-buy-cash'
import { BuyInput } from './buy-input'
import type { ListSummary, Stock } from '../types'
import { ValueChainsField, type ChainChoice } from './value-chains-field'
import { CheckGroup, FieldMessage, Required, SelectField } from './form-controls'
import { errorProps } from './form-field-props'
import { TagInput } from './tag-input'

type StockFormProps =
  | { mode: 'create'; lists: ListSummary[]; chains: readonly ChainChoice[]; portfolios: readonly PortfolioChoice[]; cashRead?: CashReader; inDialog?: boolean; onCancel?: () => void }
  | { mode: 'edit'; stock: Stock; chains: readonly ChainChoice[]; inDialog?: boolean; onCancel?: () => void }

type FormAlert =
  | { kind: 'exists'; existingStockId: string }
  | { kind: 'missing' }
  | { kind: 'listGone' }
  | { kind: 'network' }
  | { kind: 'saveFailed' }
  | { kind: 'short'; text: string }
  | { kind: 'problems'; problems: { path: string; message: string }[] }
type Focus = { target: FieldName | 'alert'; n: number }

const half = 'md:col-span-2'

/** What the form shows for an answer that was not a success. */
function interpret(result: StockFormResult, mode: StockFormProps['mode']): { alert: FormAlert | null; errors?: FieldErrors; chains?: ChainErrors; focus: FieldName | 'alert' } {
  if (result.code === 'stock_exists' && result.existingStockId) {
    return { alert: { kind: 'exists', existingStockId: result.existingStockId }, focus: 'alert' }
  }
  if (result.code === 'insufficient_cash' && result.short) return { alert: { kind: 'short', text: shortText(result.short) }, focus: 'alert' }
  if (result.status === 404) {
    return {
      alert: mode === 'edit' ? { kind: 'missing' } : { kind: 'listGone' },
      focus: 'alert',
    }
  }
  if (result.status === 400 && result.errors.length > 0) {
    const { fields, chains, rest } = splitServerErrors(result.errors)
    return {
      alert: rest.length > 0 ? { kind: 'problems', problems: rest } : null,
      errors: fields,
      chains,
      focus: rest.length > 0 ? 'alert' : (firstInvalid(fields) ?? 'alert'),
    }
  }
  return { alert: { kind: result.status === 0 ? 'network' : 'saveFailed' }, focus: 'alert' }
}

/** Add stock and Edit stock (ux-design.md): one form, the market and ticker locked in edit mode. */
const NEW_PORTFOLIO = '__new__'

const symbolOf = (currency: 'USD' | 'THB' | null) => (currency === 'THB' ? '฿' : currency === 'USD' ? '$' : undefined)

export function StockForm(props: StockFormProps) {
  const { t } = useTranslation(['stocks', 'common', 'shares'])
  const ts = (key: 'dialog.portfolioNew') => t(key, { ns: 'shares' })
  const stock = props.mode === 'edit' ? props.stock : undefined
  const fetcher = useFetcher<StockFormResult>()
  const formRef = useRef<HTMLFormElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const sending = useRef(false)
  const [values, setValues] = useState<FormValues>(() => (stock ? valuesFromStock(stock) : { ...emptyValues(), buyPortfolioId: props.mode === 'create' ? (props.portfolios[0]?.id ?? '') : '' }))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [chainErrors, setChainErrors] = useState<ChainErrors>({ rows: {} })
  const [alert, setAlert] = useState<FormAlert | null>(null)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [answered, setAnswered] = useState<unknown>(null)
  const [settingCurrency, setSettingCurrency] = useState<PortfolioChoice | null>(null)
  const buyPortfolioRef = useRef<HTMLButtonElement | null>(null)
  const buyLanguageKey = useLanguageKey(buyPortfolioRef)
  const pending = fetcher.state !== 'idle'
  const { market } = values
  const choices = props.mode === 'create' ? props.portfolios : []
  const costCurrency = costCurrencyOf(values, choices)
  // A held stock bought into a portfolio with no currency cannot be saved until the currency is set (FR-008).
  const buyPicked = values.held && values.heldMode === 'trade' ? choices.find((p) => p.id === values.buyPortfolioId) : undefined
  const buyProblem = buyPicked && buyPicked.currency === null ? buyPicked : null
  const ticker = stock?.ticker ?? values.ticker
  // The first buy's cash (portfolio-cash FR-011): a new Main has none, an existing portfolio is read; the Deposit tops up what is missing.
  const [typedDeposit, setTypedDeposit] = useState({ text: '', edited: false })
  const buyInput = props.mode === 'create' ? firstBuyInput(values) : null
  const buyingIn = props.mode === 'create' && values.held && values.heldMode === 'trade'
  const isNewPortfolio = choices.length === 0
  const cash = usePortfolioCash(props.mode === 'create' ? props.cashRead : undefined, buyingIn && values.buyPortfolioId ? [values.buyPortfolioId] : [])
  const need = buyingIn ? depositNeed(buyInput, costCurrency, isNewPortfolio, values.buyPortfolioId ? cash.of(values.buyPortfolioId).read : null) : { shown: false, missing: '0.0000' }
  const depositValue = depositText(need, typedDeposit)
  const depositCheck = need.shown && buyInput ? checkDeposit(depositValue, need) : null
  const depositError = depositCheck && !depositCheck.ok
    ? depositCheck.problem === 'short'
      ? t('trade.short', { ns: 'cash', currency: costCurrency ?? 'USD', amount: amountText(depositCheck.short ?? '0') })
      : t('form.problem', { field: t('actions.deposit', { ns: 'cash' }), message: serverMessageText(depositCheck.problem === 'required' ? MESSAGES.required : MESSAGES.cashAmountFormat, t) })
    : null

  const requestFocus = (target: FieldName | 'alert') => setFocus((f) => ({ target, n: (f?.n ?? 0) + 1 }))

  useEffect(() => {
    if (!focus) return
    if (focus.target === 'alert') alertRef.current?.focus()
    else if (focus.target === 'chains') formRef.current?.querySelector<HTMLElement>('[data-chain-picker][aria-invalid="true"]')?.focus()
    else formRef.current?.querySelector<HTMLElement>(`[data-field="${focus.target}"]`)?.focus()
  }, [focus])

  useEffect(() => {
    if (fetcher.state === 'idle') sending.current = false
  }, [fetcher.state])

  // A new answer from the action becomes the form's alert and field errors (adjusted during render, not in an effect).
  if (fetcher.data && fetcher.data !== answered) {
    const outcome = interpret(fetcher.data, props.mode)
    setAnswered(fetcher.data)
    setAlert(outcome.alert)
    if (outcome.errors) setErrors(outcome.errors)
    if (outcome.chains) setChainErrors(outcome.chains)
    requestFocus(outcome.focus)
  }

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (key in errors) setErrors(({ [key as FieldName]: _gone, ...rest }) => rest)
    if ((key === 'held' && value === false) || key === 'heldMode')
      setErrors(({ buyDate: _d, buyTime: _t, buyShares: _s, buyPrice: _p, buyFee: _f, buyNote: _n, ...rest }) => rest)
  }

  const setMarket = (next: Market) => {
    setValues((v) => ({ ...v, market: next, exchange: '', indexMembership: [], setIndustryGroup: '' }))
    setErrors(({ market: _m, exchange: _e, indexMembership: _i, setIndustryGroup: _s, ...rest }) => rest)
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sending.current) return
    setAlert(null)
    const checked = checkValues(values)
    if (!checked.ok) {
      setErrors(checked.errors)
      setChainErrors(checked.chains)
      const first = firstInvalid(checked.errors)
      if (first) requestFocus(first)
      else if (buyProblem) buyPortfolioRef.current?.focus()
      return
    }
    if (buyProblem) {
      buyPortfolioRef.current?.focus()
      return
    }
    if (depositError) {
      formRef.current?.querySelector<HTMLElement>('#stock-buyDeposit')?.focus()
      return
    }
    setErrors({})
    setChainErrors({ rows: {} })
    const body = stock
      ? patchBody(checked.input, values, stock)
      : createBody(checked.input, values, values.economicCycle !== '', checked.held?.kind === 'trade' && depositCheck?.ok ? { kind: 'trade', body: { ...checked.held.body, deposit: depositCheck.amount } } : checked.held)
    if (stock && Object.keys(body).length === 0) {
      toast(t('form.noChanges'))
      return
    }
    sending.current = true
    void fetcher.submit(body as Parameters<typeof fetcher.submit>[0], { method: stock ? 'patch' : 'post', encType: 'application/json' })
  }

  const exchanges = market ? EXCHANGES_BY_MARKET[market] : []
  const indexes = market ? INDEXES_BY_MARKET[market] : []
  const cycleDefault = values.economicCycle === '' ? defaultCycle(values.gicsSector) : ''
  const lists = props.mode === 'create' ? props.lists : []
  const portfolios = props.mode === 'create' ? props.portfolios : []

  return (
    <>
    <form ref={formRef} onSubmit={onSubmit} noValidate className={props.inDialog ? 'space-y-6' : 'max-w-4xl space-y-6'}>
      {alert ? (
        <Alert ref={alertRef} variant="destructive" tabIndex={-1} className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription>
            {alert.kind === 'exists' ? (
              <>
                {t('form.exists', { ticker, market })}{' '}
                <Link to={`/stocks/${encodeURIComponent(alert.existingStockId)}`} className="underline">
                  {t('form.openStock', { ticker })}
                </Link>
              </>
            ) : alert.kind === 'missing' ? (
              <>
                {t('form.missing')}{' '}
                <Link to="/stocks" className="underline">
                  {t('form.goToStocks')}
                </Link>
              </>
            ) : alert.kind === 'short' ? (
              alert.text
            ) : alert.kind === 'problems' ? (
              alert.problems
                .map((p) => `${p.path || t('form.request')} ${serverMessageText(p.message, t)}`)
                .join('. ')
            ) : (
              t(`form.${alert.kind}`)
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('form.identity')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            {stock ? (
              <>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{t('fields.market')}</p>
                  <p className="text-sm">{stock.market}</p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{t('fields.ticker')}</p>
                  <p className="font-mono text-sm">{stock.ticker}</p>
                </div>
                <FieldDescription className={half}>{t('form.lockedNote')}</FieldDescription>
              </>
            ) : (
              <>
                <FieldSet data-invalid={errors.market ? true : undefined}>
                  <FieldLegend variant="label" id="stock-market-legend">
                    {t('fields.market')}
                    <Required />
                  </FieldLegend>
                  <RadioGroup
                    value={market}
                    onValueChange={(next) => setMarket(next as Market)}
                    aria-required="true"
                    aria-labelledby="stock-market-legend"
                    {...errorProps('market', errors.market)}
                    className="flex gap-4"
                  >
                    {(['US', 'TH'] as const).map((m, index) => (
                      <Field key={m} orientation="horizontal" className="w-auto">
                        <RadioGroupItem value={m} id={`stock-market-${m}`} data-field={index === 0 ? 'market' : undefined} />
                        <FieldLabel htmlFor={`stock-market-${m}`} className="font-normal">
                          {m}
                        </FieldLabel>
                      </Field>
                    ))}
                  </RadioGroup>
                  <FieldMessage name="market" error={errors.market} />
                </FieldSet>
                <Field data-invalid={errors.ticker ? true : undefined}>
                  <FieldLabel htmlFor="stock-ticker">
                    {t('fields.ticker')}
                    <Required />
                  </FieldLabel>
                  <Input
                    id="stock-ticker"
                    data-field="ticker"
                    value={values.ticker}
                    // Upper case as typed (ASCII only); the domain rule normalises again on submit.
                    onChange={(e) => set('ticker', e.target.value.replace(/[a-z]/g, (c) => c.toUpperCase()))}
                    autoComplete="off"
                    maxLength={12}
                    aria-required="true"
                    className="max-w-40 font-mono uppercase"
                    {...errorProps('ticker', errors.ticker)}
                  />
                  <FieldMessage name="ticker" error={errors.ticker} />
                </Field>
              </>
            )}
            <SelectField
              name="exchange"
              required
              options={exchanges}
              value={values.exchange}
              onChange={(v) => set('exchange', v)}
              placeholder={market ? t('form.selectExchange') : t('form.chooseMarketFirst')}
              disabled={!market}
              error={errors.exchange}
            />
            <div className="space-y-0.5">
              <p className="text-sm font-medium">{t('form.currency')}</p>
              <p className="text-sm">{market ? <span>{CURRENCY_BY_MARKET[market]}</span> : <span className="text-muted-foreground">{t('form.currencyFromMarket')}</span>}</p>
            </div>
            <Field data-invalid={errors.name ? true : undefined} className={half}>
              <FieldLabel htmlFor="stock-name">
                {t('fields.name')}
                <Required />
              </FieldLabel>
              <Input
                id="stock-name"
                data-field="name"
                value={values.name}
                onChange={(e) => set('name', e.target.value)}
                maxLength={200}
                aria-required="true"
                {...errorProps('name', errors.name)}
              />
              <FieldMessage name="name" error={errors.name} />
            </Field>
            <CheckGroup
              name="indexMembership"
              options={indexes}
              value={values.indexMembership}
              onChange={(v) => set('indexMembership', v)}
              error={errors.indexMembership}
              empty={t('form.chooseMarketIndexes')}
              className={half}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('form.classification')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <SelectField
              name="gicsSector"
              lens="gicsSector"
              options={LENS_VALUES.gicsSector}
              value={values.gicsSector}
              onChange={(v) => set('gicsSector', v)}
              error={errors.gicsSector}
            />
            {market === 'TH' ? (
              <SelectField
                name="setIndustryGroup"
                lens="setIndustryGroup"
                options={LENS_VALUES.setIndustryGroup}
                value={values.setIndustryGroup}
                onChange={(v) => set('setIndustryGroup', v)}
                error={errors.setIndustryGroup}
              />
            ) : null}
            <SelectField
              name="economicCycle"
              lens="economicCycle"
              options={LENS_VALUES.economicCycle}
              value={values.economicCycle}
              shownValue={cycleDefault}
              onChange={(v) => set('economicCycle', v)}
              error={errors.economicCycle}
              badge={
                cycleDefault ? (
                  <Badge variant="outline" className="text-xs">
                    {t('form.default')}
                  </Badge>
                ) : null
              }
            />
            <SelectField name="size" lens="size" options={LENS_VALUES.size} value={values.size} onChange={(v) => set('size', v)} error={errors.size} />
            <SelectField name="style" lens="style" options={LENS_VALUES.style} value={values.style} onChange={(v) => set('style', v)} error={errors.style} />
            <SelectField
              name="volatility"
              lens="volatility"
              options={LENS_VALUES.volatility}
              value={values.volatility}
              onChange={(v) => set('volatility', v)}
              error={errors.volatility}
            />
            <SelectField
              name="lynchType"
              lens="lynchType"
              options={LENS_VALUES.lynchType}
              value={values.lynchType}
              onChange={(v) => set('lynchType', v)}
              error={errors.lynchType}
            />
            <SelectField
              name="lifeCycle"
              lens="lifeCycle"
              options={LENS_VALUES.lifeCycle}
              value={values.lifeCycle}
              onChange={(v) => set('lifeCycle', v)}
              error={errors.lifeCycle}
            />
            <SelectField name="moat" lens="moat" options={LENS_VALUES.moat} value={values.moat} onChange={(v) => set('moat', v)} error={errors.moat} />
            <CheckGroup
              name="customers"
              lens="customers"
              options={LENS_VALUES.customers}
              value={values.customers}
              onChange={(v) => set('customers', v)}
              error={errors.customers}
              className={half}
            />
            <CheckGroup
              name="revenueTypes"
              lens="revenueTypes"
              options={LENS_VALUES.revenueTypes}
              value={values.revenueTypes}
              onChange={(v) => set('revenueTypes', v)}
              error={errors.revenueTypes}
              className={half}
            />
            <Field data-invalid={errors.themes ? true : undefined} className={half}>
              <FieldLabel htmlFor="stock-themes">{t('fields.themes')}</FieldLabel>
              <TagInput
                id="stock-themes"
                dataField="themes"
                label={t('fields.themes')}
                value={values.themes}
                onChange={(v) => set('themes', v)}
                invalid={Boolean(errors.themes)}
                describedBy={errors.themes ? 'stock-themes-error' : undefined}
              />
              <FieldMessage name="themes" error={errors.themes} />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('chainsField.title')}</h2>
          </CardTitle>
          <FieldDescription>{t('chainsField.description')}</FieldDescription>
        </CardHeader>
        <CardContent>
          <ValueChainsField
            rows={values.chains}
            chains={props.chains}
            errors={chainErrors}
            disabled={pending}
            onChange={(rows) => {
              set('chains', rows)
              setChainErrors({ rows: {} })
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('form.holding')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {props.mode === 'edit' ? (
            <div className="space-y-2 text-sm">
              <p>{t('form.heldNowTrades')}</p>
              <Link to={`/stocks/${encodeURIComponent(props.stock.id)}?tab=transactions#position`} className="underline">
                {t('form.goToPosition')} →
              </Link>
            </div>
          ) : (
            <FieldGroup className="grid gap-4 md:grid-cols-2">
              <Field orientation="horizontal" className={half}>
                <Checkbox
                  id="stock-held"
                  data-field="held"
                  checked={values.held}
                  disabled={pending}
                  onCheckedChange={(on) => set('held', on === true)}
                />
                <FieldLabel htmlFor="stock-held" className="font-normal">
                  {t('form.held')}
                </FieldLabel>
              </Field>
              {values.held ? (
                <>
                  <FieldSet className={half}>
                    <FieldLegend variant="label" id="stock-heldMode-legend">
                      {t('form.holdMode')}
                    </FieldLegend>
                    <RadioGroup
                      value={values.heldMode}
                      onValueChange={(next) => set('heldMode', next as 'trade' | 'unknown')}
                      aria-labelledby="stock-heldMode-legend"
                      disabled={pending}
                      className="flex flex-wrap gap-4"
                    >
                      {(['trade', 'unknown'] as const).map((mode) => (
                        <Field key={mode} orientation="horizontal" className="w-auto">
                          <RadioGroupItem value={mode} id={`stock-heldMode-${mode}`} />
                          <FieldLabel htmlFor={`stock-heldMode-${mode}`} className="font-normal">
                            {mode === 'trade' ? t('form.holdTrade') : t('form.holdUnknown')}
                          </FieldLabel>
                        </Field>
                      ))}
                    </RadioGroup>
                  </FieldSet>
                  {values.heldMode === 'trade' ? (
                    <>
                      <Field>
                        <FieldLabel htmlFor="stock-buyPortfolioId">{t('form.buyPortfolio')}</FieldLabel>
                        <Select
                          key={buyLanguageKey}
                          value={values.buyPortfolioId || NEW_PORTFOLIO}
                          onValueChange={(v) => set('buyPortfolioId', v === NEW_PORTFOLIO ? '' : v)}
                          disabled={pending || portfolios.length === 0}
                        >
                          <SelectTrigger
                            id="stock-buyPortfolioId"
                            ref={buyPortfolioRef}
                            className="w-full"
                            aria-invalid={buyProblem ? true : undefined}
                            aria-describedby={[portfolios.length === 0 ? 'stock-buyPortfolio-hint' : '', buyProblem ? 'stock-buyPortfolio-error' : ''].filter(Boolean).join(' ') || undefined}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {portfolios.length === 0 ? (
                              <SelectItem value={NEW_PORTFOLIO}>{ts('dialog.portfolioNew')}</SelectItem>
                            ) : (
                              portfolios.map((p) => <PortfolioOption key={p.id} portfolio={p} />)
                            )}
                          </SelectContent>
                        </Select>
                        {portfolios.length === 0 ? <FieldDescription id="stock-buyPortfolio-hint">{t('dialog.portfolioNewHint', { ns: 'shares', currency: costCurrency ?? 'USD' })}</FieldDescription> : null}
                        {buyProblem ? (
                          <PortfolioProblem
                            id="stock-buyPortfolio-error"
                            message={issueText({ kind: 'unset', portfolioId: buyProblem.id, name: buyProblem.name })}
                            onSetCurrency={() => setSettingCurrency(buyProblem)}
                          />
                        ) : null}
                      </Field>
                      <BuyInput name="buyDate" label={t('form.buyDate')} type="date" required values={values} errors={errors} pending={pending} set={set} max={localToday()} />
                      <BuyInput name="buyTime" label={t('form.buyTime')} type="time" values={values} errors={errors} pending={pending} set={set} />
                      <BuyInput name="buyShares" label={t('form.buyShares')} required decimal values={values} errors={errors} pending={pending} set={set} />
                      <BuyInput name="buyPrice" label={t('form.buyPrice')} required decimal addon={symbolOf(costCurrency)} values={values} errors={errors} pending={pending} set={set} />
                      <BuyInput name="buyFee" label={t('form.buyFee')} decimal addon={symbolOf(costCurrency)} values={values} errors={errors} pending={pending} set={set} />
                      {need.shown ? (
                        <Field data-invalid={depositError ? true : undefined}>
                          <FieldLabel htmlFor="stock-buyDeposit">{t('actions.deposit', { ns: 'cash' })}</FieldLabel>
                          <InputGroup>
                            {symbolOf(costCurrency) ? (
                              <InputGroupAddon>
                                <span aria-hidden="true">{symbolOf(costCurrency)}</span>
                              </InputGroupAddon>
                            ) : null}
                            <InputGroupInput
                              id="stock-buyDeposit"
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              value={depositValue}
                              disabled={pending}
                              onChange={(e) => setTypedDeposit({ text: e.target.value, edited: true })}
                              className="tabular-nums"
                              aria-invalid={depositError ? true : undefined}
                              aria-describedby={['stock-buyDeposit-hint', depositError ? 'stock-buyDeposit-error' : ''].filter(Boolean).join(' ')}
                            />
                          </InputGroup>
                          <FieldDescription id="stock-buyDeposit-hint">{t('trade.depositHint', { ns: 'cash', name: choices.find((p) => p.id === values.buyPortfolioId)?.name ?? 'Main' })}</FieldDescription>
                          {depositError ? <FieldError id="stock-buyDeposit-error">{depositError}</FieldError> : null}
                        </Field>
                      ) : null}
                      <div className={half}>
                        <BuyInput name="buyNote" label={t('form.buyNote')} values={values} errors={errors} pending={pending} set={set} />
                      </div>
                    </>
                  ) : null}
                  <FieldDescription className={half}>{t('form.amountHint')}</FieldDescription>
                </>
              ) : null}
            </FieldGroup>
          )}
        </CardContent>
      </Card>

      {props.mode === 'create' ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t('form.lists')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {lists.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                <Trans
                  t={t}
                  i18nKey="form.noLists"
                  components={{ lists: <Link to="/lists" className="underline" /> }}
                />
              </p>
            ) : (
              <FieldSet>
                <FieldLegend variant="label" className="sr-only">
                  {t('form.addToLists')}
                </FieldLegend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {lists.map((list) => (
                    <Field key={list.id} orientation="horizontal" className="w-auto">
                      <Checkbox
                        id={`stock-list-${list.id}`}
                        checked={values.listIds.includes(list.id)}
                        onCheckedChange={(on) =>
                          set('listIds', on === true ? [...values.listIds, list.id] : values.listIds.filter((id) => id !== list.id))
                        }
                      />
                      <FieldLabel htmlFor={`stock-list-${list.id}`} className="font-normal">
                        {list.name}
                      </FieldLabel>
                    </Field>
                  ))}
                </div>
              </FieldSet>
            )}
          </CardContent>
        </Card>
      ) : null}

      <div
        className={
          props.inDialog
            ? 'sticky bottom-0 -mx-4 flex flex-col-reverse gap-2 border-t bg-popover px-4 py-3 sm:flex-row sm:justify-end'
            : 'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end'
        }
      >
        {props.onCancel ? (
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={props.onCancel}>
            {t('common:cancel')}
          </Button>
        ) : (
          <Button variant="outline" asChild className="w-full sm:w-auto">
            <Link to={stock ? `/stocks/${stock.id}` : '/stocks'}>{t('common:cancel')}</Link>
          </Button>
        )}
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('form.saving') : stock ? t('form.saveChanges') : t('form.saveStock')}
        </Button>
      </div>
    </form>
    <SetCurrencyDialog portfolio={settingCurrency} onOpenChange={(open) => !open && setSettingCurrency(null)} returnFocusTo={buyPortfolioRef} />
    </>
  )
}
