import { parseDecimal } from '@investhesis/domain'
import { formatMoney } from '@/lib/number-format'

/** `"7990.00"` as `$7,990.00` (an own-currency figure with two places); `null` counts as zero. */
export const ownMoney = (text: string | null, currency: 'USD' | 'THB') => formatMoney(parseDecimal(text ?? '0', 2) ?? 0n, 2, currency)
