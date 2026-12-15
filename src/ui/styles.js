/* All the app's CSS. Sizes are in rem, and the root font size follows the screen width
 * (20px at 1920 wide), so the layout looks the same on the TV and in desktop Chrome.
 * Chromium 76: no gap on flex (grid gap is fine), no aspect-ratio, no :focus-visible. */

export var CSS = [
  'html{font-size:calc(100vw / 96)!important;overflow:hidden!important;background:#0b0c10}',
  'body{margin:0!important;overflow:hidden!important;background:#0b0c10}',
  '#dflix-app{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483600;background:#0b0c10;color:#e8e8ec;',
  '  font-family:"Samsung One","SamsungOne",Roboto,"Segoe UI",Arial,sans-serif;font-size:1rem;line-height:1.35;overflow:hidden}',
  '#dflix-app *{box-sizing:border-box}',
  '.screen{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;padding:0 0 4rem}',

  /* top bar */
  '.topbar{display:flex;align-items:center;padding:1.6rem 3rem 0.6rem}',
  '.brand{font-size:1.6rem;font-weight:700;letter-spacing:0.06em;margin-right:2rem}',
  '.brand b{color:#f5b301}',
  '.build{margin-left:auto;margin-right:1rem;color:#6c6f7a;font-size:0.8rem}',
  '.btn.small{padding:0.35rem 0.9rem;font-size:0.85rem;margin-right:0}',
  '.btn{display:inline-block;padding:0.55rem 1.4rem;margin-right:0.8rem;border-radius:0.4rem;background:#1f2129;',
  '  color:#e8e8ec;font-size:1rem;border:0.15rem solid transparent}',
  '.btn.primary{background:#f5b301;color:#111;font-weight:700}',
  '.btn.focused{border-color:#fff;background:#3a3d49}',
  '.btn.primary.focused{background:#ffd34d}',

  /* rows of cards */
  '.row{margin:0 0 0.6rem}',
  '.row h2{font-size:1.2rem;font-weight:600;margin:0.6rem 3rem 0;color:#cfd0d6}',
  '.row-items{display:flex;flex-wrap:nowrap;overflow:hidden;padding:0.8rem 2.4rem 0.4rem}',
  '.card{flex:0 0 auto;width:9rem;margin:0 0.6rem;border-radius:0.5rem;transition:transform 0.12s}',
  '.card .art{position:relative;width:9rem;height:13.5rem;border-radius:0.5rem;overflow:hidden;background:#1c1e26;',
  '  border:0.18rem solid transparent}',
  '.card .art img{width:100%;height:100%;object-fit:cover;display:block}',
  '.card .noart{position:absolute;left:0;top:0;right:0;bottom:0;padding:0.8rem;font-size:0.95rem;color:#9a9ca6;',
  '  display:flex;align-items:flex-end}',
  '.card .label{font-size:0.85rem;color:#9a9ca6;margin-top:0.35rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.card.focused{transform:scale(1.07)}',
  '.card.focused .art{border-color:#fff}',
  '.card.focused .label{color:#fff}',
  '.card.wide{width:16rem}',
  '.card.wide .art{width:16rem;height:9rem}',
  '.progress{position:absolute;left:0;right:0;bottom:0;height:0.3rem;background:rgba(255,255,255,0.25)}',
  '.progress div{height:100%;background:#f5b301}',

  /* messages */
  '.note{margin:1rem 3rem;color:#9a9ca6;font-size:1.1rem}',
  '.note.error{color:#ff8a80}',
  '.toast{position:fixed;left:50%;bottom:3rem;transform:translateX(-50%);background:#2a2d38;color:#fff;',
  '  font-family:"Samsung One","SamsungOne",Roboto,"Segoe UI",Arial,sans-serif;',
  '  padding:0.8rem 1.6rem;border-radius:0.5rem;font-size:1.1rem;z-index:2147483647;opacity:0;transition:opacity 0.2s}',
  '.toast.on{opacity:1}',

  /* title screen */
  '.backdrop{position:absolute;left:0;top:0;width:100%;height:36rem;object-fit:cover;opacity:0.45}',
  '.backdrop-fade{position:absolute;left:0;top:0;width:100%;height:36.1rem;',
  '  background:linear-gradient(to bottom,rgba(11,12,16,0) 40%,#0b0c10 100%),linear-gradient(to right,#0b0c10 0%,rgba(11,12,16,0) 70%)}',
  '.title-body{position:relative}',
  '.details{padding:5rem 3rem 1rem;max-width:62rem}',
  '.details h1{font-size:2.6rem;margin:0 0 0.4rem;line-height:1.1}',
  '.tagline{color:#cfd0d6;font-style:italic;margin-bottom:0.6rem}',
  '.meta{color:#b5b7c0;margin-bottom:0.8rem}',
  '.meta span{margin-right:1.2rem}',
  '.overview{color:#d6d7dc;font-size:1.05rem;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:1.4rem}',
  '.chips{display:flex;flex-wrap:nowrap;overflow:hidden;padding:0.6rem 2.4rem 0.2rem}',
  '.chip{flex:0 0 auto;padding:0.4rem 1.1rem;margin:0 0.6rem;border-radius:2rem;background:#1f2129;color:#cfd0d6;',
  '  border:0.15rem solid transparent}',
  '.chip.current{background:#3a3d49;color:#fff}',
  '.chip.focused{border-color:#fff}',
  '.ep .label{white-space:normal;height:2.3rem}',
  '.ep-num{position:absolute;left:0.5rem;top:0.4rem;font-size:0.85rem;background:rgba(0,0,0,0.65);padding:0.1rem 0.5rem;border-radius:0.3rem}',

  /* search */
  '.search{display:flex;padding:0 3rem}',
  '.kbd-side{flex:0 0 22rem;margin-right:2rem}',
  '.query{height:3.2rem;font-size:1.6rem;border-bottom:0.15rem solid #3a3d49;margin:0.4rem 0 1rem;white-space:nowrap;overflow:hidden}',
  '.query .ph{color:#6c6f7a}',
  '.kbd{display:grid;grid-template-columns:repeat(6,1fr);grid-gap:0.4rem}',
  '.key{height:2.8rem;line-height:2.4rem;text-align:center;border-radius:0.4rem;background:#1f2129;font-size:1.2rem;',
  '  border:0.15rem solid transparent;text-transform:uppercase}',
  '.key.wide{grid-column:span 2;text-transform:none;font-size:1rem}',
  '.key.focused{border-color:#fff;background:#3a3d49}',
  '.results{flex:1 1 auto;height:52rem;overflow:hidden}',
  '.results-grid{display:flex;flex-wrap:wrap;padding:0.4rem 0}',
  '.results-grid .card{margin-bottom:1.2rem}',

  /* log */
  '.log{margin:0 3rem;height:44rem;overflow:hidden;font-family:Consolas,monospace;font-size:0.9rem;color:#b5b7c0;',
  '  background:#111319;padding:1rem;border-radius:0.5rem;white-space:pre-wrap}',

  /* TV checks */
  '.btn.small + .btn.small{margin-left:0.6rem}',
  '.checks-buttons{padding:0.6rem 3rem 0.4rem}',
  '.checks-buttons .btn{margin-bottom:0.6rem}',
  '.checks-table{margin:0.4rem 3rem;border-collapse:collapse;width:calc(100% - 6rem);font-size:1rem}',
  '.checks-table th{text-align:left;vertical-align:top;width:13rem;padding:0.55rem 1rem 0.55rem 0;color:#9a9ca6;',
  '  font-weight:600;white-space:nowrap}',
  '.checks-table td{padding:0.55rem 0;color:#e8e8ec;word-break:break-word}',
  '.checks-table tr{border-bottom:0.08rem solid #23252e}',
  '.checks-video{position:fixed;left:0;top:0;right:0;bottom:0;z-index:10;background:#000}',
  '.checks-video video{width:100%;height:100%;object-fit:contain;display:block}',
  '.checks-info{position:absolute;left:3rem;right:3rem;bottom:2.5rem;padding:0.8rem 1.2rem;border-radius:0.4rem;',
  '  background:rgba(0,0,0,0.7);font-size:1.1rem;color:#fff}'
].join('\n');
