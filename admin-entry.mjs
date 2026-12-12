import {setupAdmin} from './admin.mjs?v=mobile3';
import {store} from './store.mjs';
const mobile = document.body.dataset.hosted==='true';
const adminStore = mobile ? {
  read:(key,fallback)=>store.read('admin:'+key,fallback),
  write:(key,value)=>store.write('admin:'+key,value)
} : store;
const mobileOcr=mobile ? async (...args)=>(await import('./browser-ocr.mjs?v=3')).browserOcr(...args) : undefined;
setupAdmin(adminStore,{mobileOcr});

