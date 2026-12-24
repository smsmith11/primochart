import {readHealthFile} from './healthFiles'

self.onmessage=async event=>{
  const {file,date,mode}=event.data
  try {
    const data=await readHealthFile(file,date,mode,new AbortController().signal,
      progress=>self.postMessage({progress}))
    self.postMessage({data})
  } catch (error) {
    self.postMessage({error:error instanceof SyntaxError?'Check the file format.':
      error instanceof Error?error.message:'Couldn’t read this file.'})
  }
}
