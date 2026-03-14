const BASE = '/api/journal'

export async function createEntry(userId, ambience, text) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, ambience, text })
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to create entry')
  return res.json()
}

export async function getEntries(userId) {
  const res = await fetch(`${BASE}/${userId}`)
  if (!res.ok) throw new Error('Failed to fetch entries')
  return res.json()
}

export async function analyzeText(text) {
  const res = await fetch(`${BASE}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text })
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Analysis failed')
  return res.json()
}

export async function analyzeEntry(entryId) {
  const res = await fetch(`${BASE}/${entryId}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Analysis failed')
  return res.json()
}

export async function getInsights(userId) {
  const res = await fetch(`${BASE}/insights/${userId}`)
  if (!res.ok) throw new Error('Failed to fetch insights')
  return res.json()
}

export async function* analyzeTextStream(text) {
  const res = await fetch(`${BASE}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, stream: true })
  })
  
  if (!res.ok) {
    let err = 'Analysis failed';
    try { err = (await res.json()).error || err; } catch(e) {}
    throw new Error(err);
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        try { yield JSON.parse(line.slice(6)) } catch {}
      }
    }
  }
}
