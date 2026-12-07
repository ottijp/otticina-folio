export function formatPublishedAt(value: string | null, now = Date.now()) {
  if (!value) return 'No published date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'No published date'
  const age = now - date.getTime()
  // 24時間以内なら時刻で表す
  if (0 <= age && age < 24 * 60 * 60 * 1000) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  }
  // 24時間より前なら日付で返す
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`
}
