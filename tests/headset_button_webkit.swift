import AppKit
import WebKit

// Run from the repo root with swift tests/headset_button_webkit.swift.
let app = NSApplication.shared
func source(_ path: String) -> String { try! String(contentsOfFile: path, encoding: .utf8) }
let code = source("web/app.js")
let render = String(code[code.range(of:"function renderMuseButton(")!.lowerBound..<code.range(of:"function setSourceMenu(")!.lowerBound])
let markup = source("web/index.html").components(separatedBy:"<div id=\"sourceControl\">")[1].components(separatedBy:"</section>")[0]
let html = """
<!doctype html><meta charset="utf-8"><style>\(source("web/style.css"))</style>
<body class="journey-theme"><div id="journeyHeader"><div id="sourceControl">\(markup)
<div id="battery">Headset</div></div>
"""
let test = """
const b=document.getElementById('connectMuse'), menu=document.getElementById('sourceActions');
const results=[];
for(const [state,requested,now] of [['disconnected',false,0],['scanning',true,1],
    ['connecting',true,500],['connecting',true,1500],['scanning',true,3500],
    ['bluetooth_unavailable',false,3700],['streaming',false,4000],['simulation',false,5000]]){
  b.requested=requested;
  const r=renderMuseButton(b,{source:state==='simulation'?'simulation':'live',stale:state!=='streaming',status:{state,model:'Muse S Athena'}},false,now);
  menu.hidden=!r.offer;
  const rect=b.getBoundingClientRect();
  const range=document.createRange();range.selectNodeContents(b);
  const box=range.getBoundingClientRect();
  if(box.width>0 && (box.left<rect.left || box.right>rect.right || box.top<rect.top || box.bottom>rect.bottom))throw Error('Overflow: '+b.textContent);
  results.push([rect.left,rect.top,rect.width,rect.height,document.getElementById('battery').getBoundingClientRect().left].join(','));
}
if(new Set(results).size!==1)throw Error('Button moved: '+results.join(' / '));
return innerWidth+'px: '+results[0];
"""
class Driver: NSObject, WKNavigationDelegate {
    var views:[WKWebView]=[]
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        webView.callAsyncJavaScript(render+test,arguments:[:],in:nil,in:.page){result in
            switch result {
            case .success(let message): print(message);self.views.removeAll{$0===webView};if self.views.isEmpty{exit(0)}
            case .failure(let error): print(error);exit(1)
            }
        }
    }
}
let driver=Driver()
for width in [375,560,900,1360] {
    let view=WKWebView(frame:NSRect(x:0,y:0,width:width,height:700))
    driver.views.append(view)
    view.navigationDelegate=driver
    view.loadHTMLString(html,baseURL:nil)
}
DispatchQueue.main.asyncAfter(deadline:.now()+25){print("timeout");exit(1)}
app.run()
