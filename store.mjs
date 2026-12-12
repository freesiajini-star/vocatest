export const store = {
  read(key,fallback) {try {return JSON.parse(localStorage.getItem('wordcheck-v2:'+key)) ?? fallback;} catch {return fallback;}},
  write(key,value) {localStorage.setItem('wordcheck-v2:'+key,JSON.stringify(value));}
};
