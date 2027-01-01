// Run after `vite build --manifest`. Pass a second build directory to see
// the change in compressed bytes, even when the asset hashes have changed.
import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'

// Each static dependency is charged once, to the first screen that needs it.
// Vite's dynamicImports describe possible later navigation, not launch costs.
const lazyScreens = {privateApp:'PrivateApp',reports:'Reports',miniExamples:'MiniExamples'}

export function measureBundle(directory='dist') {
  const manifest = JSON.parse(readFileSync(join(directory,'.vite','manifest.json'),'utf8'))
  const groups = new Map()
  function visit(key,group) {
    const chunk = manifest[key]
    if (!chunk?.file) throw new Error('Missing bundle manifest entry for '+key)
    if (groups.has(chunk.file)) return
    groups.set(chunk.file,group)
    for (const dependency of chunk.imports ?? []) visit(dependency,group)
  }
  visit('index.html','initial')
  // Vite sometimes keys a shared dynamic entry by a build-specific hash.
  const warnings = []
  for (const [group,name] of Object.entries(lazyScreens)) {
    const entry = Object.keys(manifest).find(key=>manifest[key].isDynamicEntry && manifest[key].name===name)
    if (entry) visit(entry,group)
    else warnings.push(name+' has no separate lazy entry. Check for an inlined or renamed screen.')
  }

  // Count all built JS assets, including worker scripts outside the module graph.
  const gzipBytes = {initial:0,privateApp:0,reports:0,miniExamples:0,other:0,total:0}
  const files = []
  for (const name of readdirSync(join(directory,'assets'),{recursive:true}).sort()) {
    if (!name.endsWith('.js')) continue
    const file = 'assets/'+name.replaceAll('\\','/')
    const group = groups.get(file) ?? 'other'
    const data = readFileSync(join(directory,file))
    const size = gzipSync(data).length
    files.push({file,group,bytes:data.length,gzipBytes:size})
    gzipBytes[group] += size
    gzipBytes.total += size
    groups.delete(file)
  }
  if (groups.size) throw new Error('Missing JavaScript assets for '+[...groups.keys()].join(', '))
  return {gzipBytes,warnings,files:files.sort((a,b)=>b.gzipBytes-a.gzipBytes)}
}

if (import.meta.main) {
  const current = measureBundle(process.argv[2])
  if (process.argv[3]) {
    const previous = measureBundle(process.argv[3])
    current.warnings.push(...previous.warnings.map(message=>'Baseline build. '+message))
    current.deltaGzipBytes = Object.fromEntries(Object.entries(current.gzipBytes)
      .map(([group,size])=>[group,size-previous.gzipBytes[group]]))
  }
  console.log(JSON.stringify(current,null,2))
}
