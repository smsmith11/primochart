import {readHealthFile} from './healthFiles'

self.onmessage=async event=>{
  const {file,date,mode}=event.data
  // A large TCX, CSV or JSON file can take longer than the startup timeout.
  self.postMessage({started:true})
  if (!(file instanceof File)) return self.postMessage({unavailable:true})
  try {
    const data=await readHealthFile(file,date,mode,new AbortController().signal,
      progress=>self.postMessage({progress}))
    self.postMessage({data})
  } catch (error) {
    // Some browsers transfer a File whose contents are inaccessible here.
    if (error instanceof DOMException && ['NotReadableError','NotFoundError','SecurityError'].includes(error.name))
      return self.postMessage({unavailable:true})
    self.postMessage({error:error instanceof SyntaxError?'Check the file format.':
      error instanceof Error?error.message:'Couldn’t read this file.'})
  }
}
