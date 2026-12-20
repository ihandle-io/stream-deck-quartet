// Compile against .NET Framework 4.8. No administrator access, shell scripts or global keyboard hooks.
using System;
using System.Collections.Generic;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Windows.Automation;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Linq;
using UI=System.Windows.Automation.AutomationElement;
using Forms=System.Windows.Forms;

static class Desktop {
    const string recap="Give me a short recap of this conversation in its current language. Include decisions, work completed, open questions and the most useful next step. Do not take any action.";
    static readonly string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Meridian","Apps");
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr wnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr wnd,int cmd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr wnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr wnd,out int pid);
    static string Owner(IntPtr wnd){
        int pid; GetWindowThreadProcessId(wnd,out pid);
        try{ using(var proc=Process.GetProcessById(pid))return proc.ProcessName.ToLowerInvariant(); }catch{return "";}
    }
    static string Run(string file){
        Process.Start(new ProcessStartInfo(file){UseShellExecute=true});
        return "ok";
    }
    static IntPtr Target(bool activate){
        IntPtr fg=GetForegroundWindow();
        string owner=Owner(fg);
        if(owner=="chatgpt"||owner=="codex")return fg;
        if(!activate)return IntPtr.Zero;
        foreach(string app in new[]{"ChatGPT","Codex"}){
            var wins=Process.GetProcessesByName(app).Select(p=>p.MainWindowHandle).Where(h=>h!=IntPtr.Zero).ToList();
            if(wins.Count>1)return IntPtr.Zero;
            if(wins.Count==1){
                var h=wins[0];if(IsIconic(h))ShowWindow(h,9);
                SetForegroundWindow(h);Thread.Sleep(220);
                return GetForegroundWindow()==h?h:IntPtr.Zero;
            }
        }
        return IntPtr.Zero;
    }
    static bool App(params string[] labels){
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
        dynamic apps=shell.NameSpace("shell:AppsFolder");
        if(apps==null)return false;
        foreach(dynamic item in apps.Items()){
            string title=item.Name as string;
            if(labels.Any(s=>string.Equals(s,title,StringComparison.OrdinalIgnoreCase))){
                item.InvokeVerb();return true;
            }
        }
        return false;
    }
    static IEnumerable<UI> Items(UI window,params ControlType[] types){
        var a=types.Select(t=>(Condition)new PropertyCondition(UI.ControlTypeProperty,t)).ToArray();
        Condition kind=a.Length>1?new OrCondition(a):a[0];
        return window.FindAll(TreeScope.Descendants,new AndCondition(kind,
            new PropertyCondition(UI.IsOffscreenProperty,false),
            new PropertyCondition(UI.IsEnabledProperty,true))).Cast<UI>();
    }
    static bool Named(UI item,string pattern){
        return Regex.IsMatch((item.Current.Name??"").Trim(),"^(?:"+pattern+")$",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
    }
    static bool Press(UI el){
        if(el==null)return false;
        object p;
        if(el.TryGetCurrentPattern(InvokePattern.Pattern,out p)){((InvokePattern)p).Invoke();return true;}
        if(el.TryGetCurrentPattern(TogglePattern.Pattern,out p)){((TogglePattern)p).Toggle();return true;}
        if(el.TryGetCurrentPattern(SelectionItemPattern.Pattern,out p)){((SelectionItemPattern)p).Select();return true;}
        if(el.TryGetCurrentPattern(ExpandCollapsePattern.Pattern,out p)){((ExpandCollapsePattern)p).Expand();return true;}
        return false;
    }
    // Only the visible Windows Settings DND control is targeted. Never modify registry policy.
    static string Dnd(){
        Run("ms-settings:notifications");
        for(int i=0;i<16;i++){
            Thread.Sleep(210);
            var h=GetForegroundWindow();
            if(Owner(h)!="systemsettings")continue;
            var elements=Items(UI.FromHandle(h),ControlType.Button,ControlType.CheckBox,ControlType.Custom)
                .Where(e=>Named(e,"Do not disturb|Nicht stören|Não incomodar")&&e.GetSupportedPatterns().Contains(TogglePattern.Pattern)).ToArray();
            if(elements.Length!=1||GetForegroundWindow()!=h)continue;
            var pattern=(TogglePattern)elements[0].GetCurrentPattern(TogglePattern.Pattern);
            var old=pattern.Current.ToggleState;
            if(old==ToggleState.Indeterminate)return "settings";
            pattern.Toggle();Thread.Sleep(180);
            var state=pattern.Current.ToggleState;
            return state==old||state==ToggleState.Indeterminate?"settings":state==ToggleState.On?"on":"off";
        }
        return "settings";
    }
    static bool Selected(UI item){
        object p;
        if(item.TryGetCurrentPattern(SelectionItemPattern.Pattern,out p))return ((SelectionItemPattern)p).Current.IsSelected;
        if(item.TryGetCurrentPattern(TogglePattern.Pattern,out p))return ((TogglePattern)p).Current.ToggleState==ToggleState.On;
        return false;
    }
    static string Picker(UI root,IntPtr h,string which){
        const string model=@"(?:GPT[- ]?\d|o[134](?:-|$)|Codex[- ]?\d)[a-zA-Z0-9. /()+-]{0,40}";
        const string effort="Low|Medium|High|Extra High|Minimal|Max|Standard|Extended";
        string pattern=which=="model"?model:which=="effort"?effort:"Speed|Fast|Fast mode|Fast mode, (?:on|off)";
        var buttons=Items(root,ControlType.Button,ControlType.ComboBox).ToList();
        string trigger=which=="effort"?"Effort|Reasoning effort|Thinking effort|Power|"+effort:which=="speed"?pattern:"Model|Choose model|Switch model|Model picker|"+model;
        var list=buttons.Where(b=>Named(b,trigger)).ToArray();
        bool nested=list.Length==0&&which!="model";
        if(nested)list=buttons.Where(b=>Named(b,"Model|Choose model|Switch model|Model picker|"+model)).ToArray();
        if(list.Length!=1||GetForegroundWindow()!=h||!Press(list[0]))return "nooptions";
        if(which=="speed"&&!nested)return "speed";
        Thread.Sleep(260);
        if(GetForegroundWindow()!=h)return "menu";
        var entries=Items(root,ControlType.MenuItem,ControlType.ListItem,ControlType.RadioButton,ControlType.CheckBox).ToList();
        if(which=="speed"){
            var matches=entries.Where(x=>Named(x,pattern)).ToArray();
            return matches.Length==1&&GetForegroundWindow()==h&&Press(matches[0])?"speed":"menu";
        }
        var options=entries.Where(x=>Named(x,pattern)).ToArray();
        if(options.Length<2||options.Count(Selected)!=1)return "menu";
        int pos=Array.FindIndex(options,Selected);
        var next=options[(pos+1)%options.Length];
        string name=next.Current.Name.Trim();
        if(GetForegroundWindow()!=h||!Regex.IsMatch(name,@"^[A-Za-z0-9. +\-]{1,39}$")||!Press(next))return "menu";
        Thread.Sleep(240);
        if(GetForegroundWindow()!=h)return "review";
        var after=Items(root,ControlType.Button,ControlType.ComboBox,ControlType.MenuItem,ControlType.RadioButton);
        bool applied=after.Any(b=>b.Current.Name.Trim()==name&&(b.Current.ControlType==ControlType.Button||b.Current.ControlType==ControlType.ComboBox||Selected(b)));
        return applied?which+":"+name:"review";
    }
    static string Assistant(string action){
        if(action=="check")return "ok";
        if(action=="copy"){Forms.Clipboard.SetText(recap);return "copied";}
        var h=Target(action!="stop"&&action!="dictate");
        if(h==IntPtr.Zero)return "chat";
        var window=UI.FromHandle(h);
        if(action=="recap"){
            var box=Items(window,ControlType.Edit,ControlType.Document).Where(e=>
                !e.Current.IsPassword&&e.Current.IsKeyboardFocusable&&
                (Regex.IsMatch(e.Current.AutomationId??"","^(prompt-textarea|composer|chat-input|message-input)$",RegexOptions.IgnoreCase)||
                Named(e,"Message ChatGPT|Ask anything|Ask ChatGPT|Message Codex|Send a message|Write a message|Prompt|Chat input"))).ToArray();
            if(box.Length!=1||GetForegroundWindow()!=h)return "input";
            object p;
            if(!box[0].TryGetCurrentPattern(ValuePattern.Pattern,out p))return "copy";
            var edit=(ValuePattern)p;
            if(edit.Current.IsReadOnly)return "copy";
            var text=edit.Current.Value??"";
            if(text.Contains(recap))return "already";
            if(text.Length>32000||GetForegroundWindow()!=h||edit.Current.Value!=text)return "draft";
            // Write the draft only. Never press Enter or Submit.
            edit.SetValue(text+(text.Length==0?"":"\n\n")+recap);
            return edit.Current.Value.Contains(recap)?"ok":"review";
        }
        if(action=="stop"||action=="dictate"||action=="chat"){
            string pattern=action=="stop"?"Stop generating|Stop response|Stop streaming|Interrupt turn|Stop turn":
              action=="dictate"?"Dictate|Start dictation|Voice input":"New chat|New thread|New conversation|New task";
            var found=Items(window,ControlType.Button).Where(b=>Named(b,pattern)).ToArray();
            return found.Length==1&&GetForegroundWindow()==h&&Press(found[0])?"ok":"blocked";
        }
        return Picker(window,h,action);
    }
    static string Execute(string[] args){
        var cmd=args[0];
        switch(cmd){
            case "awake":
                using(var parent=Process.GetProcessById(int.Parse(args[1]))){
                    if(SetThreadExecutionState(0x80000003)==0)return "failed";
                    try{parent.WaitForExit(3600000);}finally{SetThreadExecutionState(0x80000000);}
                }
                return "ok";
            case "chime": System.Media.SystemSounds.Asterisk.Play();Thread.Sleep(600);return "ok";
            case "settings":return Run("ms-settings:system");
            case "monitor":return Run(Path.Combine(Environment.SystemDirectory,"Taskmgr.exe"));
            case "focus":return Dnd();
            case "desk":
                dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
                shell.ToggleDesktop();return "ok";
            case "code":case "call":case "gpt":case "notes":case "weather":
                string custom=Path.Combine(root,cmd+".lnk");
                if(File.Exists(custom))return Run(custom);
                if(cmd=="weather")return Run("https://www.msn.com/en-us/weather/forecast/in-Berlin,Germany");
                if(cmd=="notes")return Run(Path.Combine(Environment.SystemDirectory,"notepad.exe"));
                if(cmd=="code"){
                    string code=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Microsoft VS Code","Code.exe");
                    return File.Exists(code)?Run(code):App("Visual Studio Code","Visual Studio Code - Insiders")?"ok":"failed";
                }
                if(cmd=="gpt")return App("ChatGPT")?"ok":Run("https://chatgpt.com/");
                return App("OBSBOT Center","OBSBOT TinyCam")?"ok":"failed";
            case "check":case "copy":case "recap":case "effort":case "model":case "speed":case "stop":case "dictate":case "chat":return Assistant(cmd);
        }
        return "failed";
    }
    [STAThread] static int Main(string[] args){
        try{
            var result=Execute(args);Console.WriteLine(result);
            return result=="failed"?1:0;
        }catch{Console.WriteLine("failed");return 1;}
    }
}
