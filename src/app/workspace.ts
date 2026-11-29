export type Language = 'en' | 'ta'
export type Copy = (english: string, tamil: string) => string

export type Workspace = {
  operator_name: string
  network_name: string
  business_phone: string
  business_address: string
  upi_id: string
  locale: Language
}

export const initialWorkspace: Workspace = {
  operator_name: 'Gokul',
  network_name: 'Cable TV admin',
  business_phone: '',
  business_address: '',
  upi_id: '',
  locale: 'en',
}
