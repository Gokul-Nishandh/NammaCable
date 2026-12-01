import type { Language, Workspace } from './workspace'

export const upiMobile = '9865273339'

export function whatsappLink(phone: string, text: string) {
  return 'https://wa.me/' + phone.slice(1) + '?text=' + encodeURIComponent(text)
}

export function businessMessage(network: string, language: Language, body: string, customer?: string) {
  const greeting = language === 'ta'
    ? customer ? 'அன்புள்ள ' + customer + ',' : 'அன்புள்ள ' + network + ' வாடிக்கையாளர்களே,'
    : customer ? 'Dear ' + customer + ',' : 'Dear ' + network + ' customers,'
  return [network, greeting, body].join('\n\n')
}

export function paymentReminder(
  workspace: Pick<Workspace, 'network_name' | 'upi_id'>,
  locale: Language,
  pending: { billing_month: string; outstanding_paise: number }[],
  money: (paise: number) => string,
  customer?: string,
) {
  const messageCopy = (english: string, tamil: string) => locale === 'ta' ? tamil : english
  const monthLabel = new Intl.DateTimeFormat(locale === 'ta' ? 'ta-IN' : 'en-IN', {
    month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
  })
  return businessMessage(workspace.network_name, locale, [
    messageCopy('Your cable bill balance is due.', 'உங்கள் கேபிள் கட்டணம் நிலுவையில் உள்ளது.'),
    ...pending.map((bill) => monthLabel.format(new Date(bill.billing_month)) + ' · ' + money(bill.outstanding_paise)),
    messageCopy('Total due', 'மொத்த நிலுவை') + ' ' + money(pending.reduce((sum, bill) => sum + bill.outstanding_paise, 0)),
    messageCopy('UPI mobile number', 'UPI கைபேசி எண்') + ' ' + upiMobile,
    ...(workspace.upi_id ? ['UPI ID ' + workspace.upi_id] : []),
    messageCopy('Please check the recipient name before paying.', 'பணம் செலுத்தும் முன் பெறுநரின் பெயரைச் சரிபார்க்கவும்.'),
  ].join('\n'), customer)
}
