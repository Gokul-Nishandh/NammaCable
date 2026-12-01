import type { Language } from './workspace'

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
