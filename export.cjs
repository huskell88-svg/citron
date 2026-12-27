const fs = require("node:fs");
const html = fs
  .readFileSync("public/index.html", "utf8")
  .replace(
    "'/assets/victory.wav'",
    () =>
      "'data:audio/wav;base64," +
      fs.readFileSync("public/assets/victory.wav").toString("base64") +
      "'",
  )
  .replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]+>/g, "")
  .replace(
    "lib.src='/three.js'",
    () =>
      "lib.src='data:text/javascript;base64," +
      fs.readFileSync("public/three.js").toString("base64") +
      "'",
  )
  .replace(
    /(lan(?:Host|Guest)=function\(\)\{)/g,
    "$1if(location.protocol==='file:')return nstatus('Для сети откройте игру по адресу сервера. Здесь доступны локальные партии.');",
  );
fs.writeFileSync(process.argv[2] || "Citron.html", html);
