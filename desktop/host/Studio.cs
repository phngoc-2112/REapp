using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Diagnostics;
using System.Collections.Generic;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
[assembly: System.Reflection.AssemblyTitle("REEDIT AI")]
[assembly: System.Reflection.AssemblyProduct("REEDIT AI")]
[assembly: System.Reflection.AssemblyDescription("Video reference editor for Windows")]
[assembly: System.Reflection.AssemblyVersion("0.1.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.1.0.0")]

class Studio : Form {
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string data;
    readonly WebView2 view = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 67108864 };
    readonly bool verify;
    Process engine;
    string mappedCache;
    const string Origin = "https://app.reedit.invalid/";
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] static void Main(string[] args) {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.Run(new Studio(Array.IndexOf(args,"--verify") >= 0));
    }
    Studio(bool check) {
        verify=check;
        data = Path.Combine(root, verify?(Environment.GetEnvironmentVariable("REEDIT_VERIFY_HOME")=="1"?"VerificationHome":"Verification"):"Data");
        Directory.CreateDirectory(data);
        Text="REEDIT AI"; BackColor=Color.FromArgb(16,17,22); MinimumSize=new Size(960,640);
        StartPosition=FormStartPosition.CenterScreen; ClientSize=new Size(1440,900);
        if(!verify) WindowState=FormWindowState.Maximized;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        view.DefaultBackgroundColor=BackColor; view.Dock=DockStyle.Fill; Controls.Add(view);
        Shown+=Start;
        FormClosed+=(s,e)=>{if(engine!=null&&!engine.HasExited){engine.StandardInput.Close();if(!engine.WaitForExit(1300))engine.Kill();}};
    }
    void Fail(Exception e){
        if(verify) File.WriteAllText(Path.Combine(data,"failure.txt"),e.ToString());
        else MessageBox.Show(e.Message,Text,MessageBoxButtons.OK,MessageBoxIcon.Error);
        Environment.ExitCode=1;Close();
    }
    async void Start(object s,EventArgs e) {
        try {
            string web=Path.Combine(data,"WebView");
            var args="--disk-cache-size=33554432 --disable-background-networking";
            if(verify)args+=" --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required";
            var env=await CoreWebView2Environment.CreateAsync(null,web,new CoreWebView2EnvironmentOptions(args));
            await view.EnsureCoreWebView2Async(env);
            var core=view.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsWebMessageEnabled=true;
            core.Settings.AreHostObjectsAllowed=false;
            core.NavigationStarting+=(a,b)=>{if(!b.Uri.StartsWith(Origin,StringComparison.Ordinal))b.Cancel=true;};
            core.NewWindowRequested+=(a,b)=>b.Handled=true;
            core.PermissionRequested+=(a,b)=>b.State=CoreWebView2PermissionState.Deny;
            core.SetVirtualHostNameToFolderMapping("app.reedit.invalid",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.DenyCors);
            string config=Path.Combine(data,"settings.json");
            mappedCache=Path.Combine(data,"Cache");
            if(File.Exists(config)){
                var options=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(config));
                if(options.ContainsKey("Cache"))mappedCache=(string)options["Cache"];
            }
            Directory.CreateDirectory(mappedCache);
            core.SetVirtualHostNameToFolderMapping("media.reedit.invalid",mappedCache,CoreWebView2HostResourceAccessKind.Allow);
            core.WebMessageReceived+=Message;
            var psi=new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"),"-B -u -X utf8 engine/main.py"){
                WorkingDirectory=root,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8,UseShellExecute=false,CreateNoWindow=true
            };
            psi.EnvironmentVariables["REEDIT_HOME"]=data;
            psi.EnvironmentVariables["OPENBLAS_NUM_THREADS"]="1";
            psi.EnvironmentVariables["OMP_NUM_THREADS"]="2";
            psi.EnvironmentVariables["TMP"]=psi.EnvironmentVariables["TEMP"]=data;
            engine=new Process{StartInfo=psi};
            engine.OutputDataReceived+=(a,b)=>{
                if(b.Data!=null && !IsDisposed)BeginInvoke(new Action(()=>Receive(b.Data)));
            };
            engine.ErrorDataReceived+=(a,b)=>{if(verify&&b.Data!=null)File.AppendAllText(Path.Combine(data,"engine.log"),b.Data+"\n");};
            engine.Start(); engine.BeginOutputReadLine();engine.BeginErrorReadLine();
            engine.EnableRaisingEvents=true;
            engine.Exited+=(a,b)=>{if(!IsDisposed&&IsHandleCreated)BeginInvoke(new Action(()=>{if(Visible)Fail(new Exception("Python engine stopped. Check the runtime folder."));}));};
            core.Navigate(Origin+"index.html"+(verify?"?verify"+(Environment.GetEnvironmentVariable("REEDIT_VERIFY_HOME")=="1"?"=home":""):""));
        } catch(Exception x){Fail(x);}
    }
    void Receive(string line) {
        if(IsDisposed||view.IsDisposed)return;
        if(line.StartsWith("CACHE ")){
            if(mappedCache!=line.Substring(6)){
                mappedCache=line.Substring(6);
                view.CoreWebView2.SetVirtualHostNameToFolderMapping("media.reedit.invalid",mappedCache,CoreWebView2HostResourceAccessKind.Allow);
            }
        } else view.CoreWebView2.PostWebMessageAsJson(line);
    }
    void Reply(object id,object result){Receive(json.Serialize(new{id=id,result=result}));}
    async void Message(object s, CoreWebView2WebMessageReceivedEventArgs ev) {
        if(!ev.Source.StartsWith(Origin,StringComparison.Ordinal))return;
        try{
            var msg=json.Deserialize<Dictionary<string,object>>(ev.WebMessageAsJson);
            var cmd=(string)msg["cmd"];var id=msg["id"];
            if(verify)File.AppendAllText(Path.Combine(data,"commands.log"),DateTime.Now.ToString("HH:mm:ss")+" "+cmd+"\n");
            if(cmd=="pick"){
                var type=(string)msg["type"];
                if(type=="folder"){
                    using(var f=new FolderBrowserDialog()){f.Description="REEDIT AI";Reply(id,f.ShowDialog(this)==DialogResult.OK?f.SelectedPath:"");}
                } else using(var f=new OpenFileDialog()){
                    f.Multiselect=type=="media"||type=="music";
                    string video="*.mp4;*.mov;*.mkv;*.webm;*.m4v;*.avi";
                    f.Filter=type=="project"?"CapCut |*.json":type=="music"?"Audio |*.mp3;*.wav;*.m4a;*.aac;*.flac;*.ogg;"+video:
                        type=="captions"?"SubRip |*.srt":"Media |"+video+(type=="media"?";*.png;*.jpg;*.jpeg;*.bmp;*.webp;*.avif":"");
                    Reply(id,f.ShowDialog(this)==DialogResult.OK?f.FileNames:new string[0]);
                }
            } else if(cmd=="drop"){
                var paths=new List<string>();
                foreach(var obj in ev.AdditionalObjects){var file=obj as CoreWebView2File;if(file!=null)paths.Add(file.Path);}
                Reply(id,paths);
            } else if(cmd=="show"){
                var p=Path.GetFullPath((string)msg["path"]);
                if(!p.StartsWith(@"\\")&&(File.Exists(p)||Directory.Exists(p)))
                    Process.Start("explorer.exe",(File.Exists(p)?"/select,":"")+"\""+p+"\"");
                Reply(id,true);
            } else if(cmd=="verify"&&verify){
                await Task.Delay(700);
                using(var f=File.Create(Path.Combine(data,"window.png")))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
                File.WriteAllText(Path.Combine(data,"verified.json"),ev.WebMessageAsJson);
                Close();
            } else {
                // ASCII escapes keep JSON independent of the user's console code page.
                var line=new StringBuilder();
                foreach(char c in ev.WebMessageAsJson)if(c>127)line.Append("\\u"+((int)c).ToString("x4"));else line.Append(c);
                engine.StandardInput.WriteLine(line.ToString());engine.StandardInput.Flush();
            }
        }catch(Exception x){Fail(x);}
    }
}
