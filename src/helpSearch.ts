// Match only the published guide text passed by the caller. A search never
// reads workout names, notes, profile fields or browser diagnostics.
function normalize(value:string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/(\d)\s*[×x]\s*(?=\d)/g,'$1 ')
    .replace(/[\s\p{P}\p{S}]+/gu,' ')
    .replace(/\b(warm up|work out|back up|sign in|heart rate|full screen)(s?)\b/g,match=>match.replace(' ',''))
    .trim()
}

const filler = new Set(['a','an','and','can','do','for','how','i','in','is','my','of','the','to','where'])
export function helpMatcher(query:string) {
  const words=normalize(query).split(' ').filter(Boolean)
  const terms=words.filter(word=>!filler.has(word))
  return (value:string) => {
    const text=normalize(value)
    if (!terms.length) return !query.trim() || (!!words.length && text.includes(words.join(' ')))
    return terms.every(term=>{
      const word=term.length>3 ? term.replace(/s$/,'') : term
      return text.includes(word)
    })
  }
}
