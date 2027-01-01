import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {measureBundle} from './bundle-size.mjs'

function build(t,manifest,files) {
  const directory = mkdtempSync(join(tmpdir(),'liftfolio-bundle-'))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  mkdirSync(join(directory,'.vite'))
  mkdirSync(join(directory,'assets'))
  writeFileSync(join(directory,'.vite','manifest.json'),JSON.stringify(manifest))
  for (const file of files) writeFileSync(join(directory,'assets',file),file)
  return directory
}

test('bundle report charges shared imports only once, defers lazy screens and includes workers',t=>{
  const files = ['main.js','shared.js','account.js','chart.js','mini.js','worker.js']
  const directory = build(t,{
    'index.html':{file:'assets/main.js',imports:['shared'],dynamicImports:['_hash']},
    shared:{file:'assets/shared.js',imports:['index.html']},
    _hash:{name:'PrivateApp',file:'assets/account.js',isDynamicEntry:true,imports:['shared']},
    charts:{name:'Reports',file:'assets/chart.js',isDynamicEntry:true,imports:['_hash','shared']},
    mini:{name:'MiniExamples',file:'assets/mini.js',isDynamicEntry:true,imports:['shared']},
  },[...files,'main.js.map','style.css'])
  const report = measureBundle(directory)
  const bytes = file=>gzipSync(file).length
  assert.deepEqual(report.warnings,[])
  assert.equal(report.files.length,files.length)
  assert.deepEqual(report.gzipBytes,{
    initial:bytes('main.js')+bytes('shared.js'),privateApp:bytes('account.js'),
    reports:bytes('chart.js'),miniExamples:bytes('mini.js'),other:bytes('worker.js'),
    total:files.reduce((sum,file)=>sum+bytes(file),0),
  })
})

test('bundle report flags a missing split and rejects a broken startup graph',t=>{
  const entry = {'index.html':{file:'assets/main.js'}}
  const report = measureBundle(build(t,entry,['main.js']))
  assert.ok(report.warnings.some(message=>message.includes('PrivateApp')))
  assert.throws(()=>measureBundle(build(t,entry,[])),/Missing JavaScript assets/)
  entry['index.html'].imports = ['missing']
  assert.throws(()=>measureBundle(build(t,entry,['main.js'])),/Missing bundle manifest entry/)
})
