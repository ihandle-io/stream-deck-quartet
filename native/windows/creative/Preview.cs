// Shared Windows host. The plugin controls each window using a UTF-8 input pipe.
using System;
using System.IO;
using System.Drawing;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows.Forms;
#if STAGE
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
#else
using System.Web.Script.Serialization;
#endif

sealed class Preview : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    Rectangle last;
    bool full;
    int result;
    [STAThread] static int Main() {
        try {
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var form = new Preview()) {
                Application.Run(form);
                return form.result;
            }
        } catch { return 1; }
    }
    Preview() {
        BackColor = Color.FromArgb(22,20,33);
        StartPosition = FormStartPosition.CenterScreen;
        KeyPreview = true;
        MinimumSize = new Size(360,240);
        var bounds = Screen.PrimaryScreen.WorkingArea;
        int w = Math.Min(1380, Math.Min(bounds.Width*4/5,bounds.Height*14/10));
        ClientSize = new Size(w,w/2);
        KeyDown += (o,e) => HandleKey(e.KeyCode);
#if STAGE
        Text = "Afterglow";
        Controls.Add(web);
        Shown += (s,e) => Start();
#else
        Text = "Prism";
        Controls.Add(image);
        image.DoubleClick += (o,e) => HandleKey(Keys.F11);
        Shown += (s,e) => Read();
#endif
    }
    void HandleKey(Keys key) {
        if (key == Keys.Escape) { Close(); return; }
        if (key != Keys.F11) return;
        WindowState = FormWindowState.Normal;
        if (!full) {
            last = Bounds;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = Screen.FromControl(this).Bounds;
        } else {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = last;
        }
        full = !full;
    }
    void Fail() { if (!IsDisposed) { result=1; Close(); } }
    void Read() {
        var reader = new Thread(() => {
            try {
                using (var input=new StreamReader(Console.OpenStandardInput(),Encoding.UTF8)) {
                    string line;
                    while ((line=input.ReadLine())!=null) {
                        if (line.Length>8000000) break;
                        // At most one outstanding frame, including during window resize.
                        Invoke(new Action<string>(Frame),line);
                    }
                }
                BeginInvoke(new Action(Close));
            } catch { if (!IsDisposed) try { BeginInvoke(new Action(Fail)); } catch {} }
        }) {IsBackground=true};
        reader.Start();
    }
#if STAGE
    readonly WebView2 web=new WebView2 {Dock=DockStyle.Fill, DefaultBackgroundColor=Color.FromArgb(7,7,26)};
    async void Start() {
        try {
            var cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Afterglow","WebView2");
            var env=await CoreWebView2Environment.CreateAsync(null,cache);
            await web.EnsureCoreWebView2Async(env);
            var view=web.CoreWebView2;
            view.Settings.AreDevToolsEnabled=false;
            view.Settings.AreDefaultContextMenusEnabled=false;
            view.Settings.AreBrowserAcceleratorKeysEnabled=false;
            view.Settings.AreHostObjectsAllowed=false;
            view.Settings.IsZoomControlEnabled=false;
            var file=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","stage.html"));
            view.NavigationStarting+=(s,e)=> {
                Uri uri;
                if (!Uri.TryCreate(e.Uri,UriKind.Absolute,out uri)||!uri.IsFile||
                    !String.Equals(uri.LocalPath,file,StringComparison.OrdinalIgnoreCase)) e.Cancel=true;
            };
            view.NewWindowRequested+=(s,e)=>e.Handled=true;
            view.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
            view.WebMessageReceived+=(s,e)=> {
                var msg=e.TryGetWebMessageAsString();
                if (msg=="Escape"||msg=="F11") BeginInvoke(new Action(()=>HandleKey(msg=="Escape"?Keys.Escape:Keys.F11)));
            };
            await view.AddScriptToExecuteOnDocumentCreatedAsync(
                "window.chrome.webview.addEventListener('message',e=>window.stage.receive([e.data],false));"+
                "window.addEventListener('keydown',e=>{if(!e.repeat&&['Escape','F11'].includes(e.key))window.chrome.webview.postMessage(e.key)})");
            view.NavigationCompleted+=(s,e)=> { if(e.IsSuccess) Read(); else Fail(); };
            view.Navigate(new Uri(file).AbsoluteUri);
        } catch { Fail(); }
    }
    void Frame(string line) { web.CoreWebView2.PostWebMessageAsJson(line); }
#else
    class Print { public string png { get; set; } public string title { get; set; } }
    readonly PictureBox image=new PictureBox { Dock=DockStyle.Fill,SizeMode=PictureBoxSizeMode.Zoom };
    readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=8000000};
    bool first=true;
    void Frame(string line) {
        var print=json.Deserialize<Print>(line);
        using (var bytes=new MemoryStream(Convert.FromBase64String(print.png)))
        using (var bitmap=Image.FromStream(bytes)) {
            var old=image.Image;
            image.Image=new Bitmap(bitmap);
            if(old!=null) old.Dispose();
            if(first) {
                var bounds=Screen.FromControl(this).WorkingArea;
                double scale=Math.Min(.83*bounds.Width/bitmap.Width,.77*bounds.Height/bitmap.Height);
                ClientSize=new Size((int)(bitmap.Width*scale),(int)(bitmap.Height*scale));
                CenterToScreen(); first=false;
            }
        }
        Text=print.title;
    }
#endif
}
