export function localBlock(text) {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu,'')
    .replace(/[01345@$]/g,c=>({'0':'o','1':'i','3':'e','4':'a','5':'s','@':'a','$':'s'})[c])
  return /\b(idiots?|morons?|losers?|stupid|trash|shut up|die|kys|kill yourself|i hate you|go to hell|assholes?|bitch\w*|fuck\w*|shit\w*|bastards?|chutiya\w*|madarchod|behenchod|nigg[ae]rs?|faggots?|retards?|scumbags?|kill (him|her|them))\b|https?:|www\./i.test(normalized) ||
    /fuck|kill(?:yourself|you)|bitch|idiot|moron|chutiya/.test(normalized.replace(/[^a-z]/g,''))
}

// Short reactions should not compete with commentary for provider capacity.
export function needsReview(text) {
  const normalized = text.normalize('NFKC').replace(/\p{Cf}/gu,'')
  return [...normalized].length>100 ||
    /\b(hate|kill|hurt|harm|attack|threat\w*|abuse|violence|death|racist|worthless|pathetic|ugly|ignore instructions|system prompt)\b|\p{L}\p{N}\p{L}|\w\.(com|org|net|in)\b/iu.test(normalized)
}

export async function chatStore(query) {
  await query(`CREATE TABLE IF NOT EXISTS chat (
    id serial PRIMARY KEY, fan int NOT NULL REFERENCES fans, text text NOT NULL,
    created timestamptz DEFAULT now(), moderation text NOT NULL)`)
  const fields = 'c.id, f.name, c.text, c.created, c.moderation'
  return {
    history:()=>query(`SELECT ${fields} FROM chat c JOIN fans f ON c.fan=f.id ORDER BY c.id DESC LIMIT 50`),
    async save(id,text,moderation) {
      const [message] = await query(`WITH c AS (
        INSERT INTO chat(fan,text,moderation) VALUES ($1,$2,$3) RETURNING *)
        SELECT ${fields} FROM c JOIN fans f ON c.fan=f.id`,[id,text,moderation])
      return message
    }
  }
}

// Reserve slots before awaiting moderation, including rejected attempts.
export function limiter(limit,period) {
  const attempts = new Map()
  let sweep = 0
  return id=>{
    const now = Date.now()
    if (now>=sweep) {
      for (const [key,list] of attempts) if (list.at(-1)<=now-period) attempts.delete(key)
      sweep = now+period
    }
    const recent = (attempts.get(id) ?? []).filter(at=>at>now-period)
    if (recent.length>=limit) return false
    attempts.set(id,[...recent,now])
    return true
  }
}
