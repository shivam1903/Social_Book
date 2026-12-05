// Minimal Gemini REST client. Free tier: keep calls rare and never send
// private user data (logs, notes, quotes).
const API = 'https://generativelanguage.googleapis.com/v1beta/models'

export function geminiConfigured(): boolean {
  return Boolean(Deno.env.get('GEMINI_API_KEY'))
}

export function geminiModel(): string {
  return Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite'
}

type Part =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } }
  | { file_data: { file_uri: string; mime_type?: string } }

export async function geminiJson<T>(parts: Part[], schema: unknown, timeoutMs = 25_000): Promise<T> {
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) throw new Error('GEMINI_API_KEY not set')
  const res = await fetch(`${API}/${geminiModel()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.4 },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const body = await res.json()
  const text =
    body.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
  return JSON.parse(text) as T
}
