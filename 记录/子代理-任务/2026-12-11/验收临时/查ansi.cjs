const A = require("D:/硅基公司/共享/工具/TUI转图片/ansi.cjs");
const s = "\x1b[38;5;196m256\x1b[48;2;10;20;30mT\x1b[0m";
console.log("input codes", [...s.slice(0,30)].map(c=>c.charCodeAt(0)));
console.log(JSON.stringify(A.解析段(s)));
console.log(JSON.stringify(A.解析段("\x1b[48;2;10;20;30mT\x1b[0m")));
console.log(JSON.stringify(A.解析段("\x1b[1;31mB\x1b[0m")));
