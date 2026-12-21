using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

internal static class MeridianFpsWatcher
{
    private const string SessionName = "QuartetMeridianFPS";
    private static readonly string DirectoryPath = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string PresentMon = Path.Combine(DirectoryPath, "PresentMon-2.6.1-x64.exe");
    private static readonly string Csv = Path.Combine(DirectoryPath, "frames.csv");
    private static readonly string Status = Path.Combine(DirectoryPath, "status.txt");

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);

    private static void AddDirectory(HashSet<string> roots, string path)
    {
        try
        {
            if (Directory.Exists(path))
                roots.Add(Path.GetFullPath(path).TrimEnd('\\') + "\\");
        }
        catch (ArgumentException) {}
        catch (IOException) {}
        catch (UnauthorizedAccessException) {}
    }

    private static HashSet<string> GetGameDirectories()
    {
        var roots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var steamPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        steamPaths.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Steam"));
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam"))
        {
            string path = key == null ? null : key.GetValue("SteamPath") as string;
            if (!String.IsNullOrWhiteSpace(path)) steamPaths.Add(path);
        }
        foreach (string steamPath in new List<string>(steamPaths))
        {
            string libraryFile = Path.Combine(steamPath, @"steamapps\libraryfolders.vdf");
            try
            {
                if (!File.Exists(libraryFile)) continue;
                foreach (Match item in Regex.Matches(File.ReadAllText(libraryFile), "\"path\"\\s*\"([^\"]+)\""))
                    steamPaths.Add(item.Groups[1].Value.Replace(@"\\", @"\"));
            }
            catch (IOException) {}
            catch (UnauthorizedAccessException) {}
        }
        foreach (string path in steamPaths) AddDirectory(roots, Path.Combine(path, @"steamapps\common"));
        foreach (DriveInfo drive in DriveInfo.GetDrives())
        {
            if (drive.DriveType != DriveType.Fixed || !drive.IsReady) continue;
            foreach (string relative in new[] { @"XboxGames", @"Epic Games", @"GOG Games", @"Program Files\Epic Games", @"Program Files (x86)\GOG Galaxy\Games" })
                AddDirectory(roots, Path.Combine(drive.RootDirectory.FullName, relative));
        }
        string config = Path.Combine(DirectoryPath, "game-directories.txt");
        if (File.Exists(config))
            foreach (string line in File.ReadAllLines(config))
                if (!String.IsNullOrWhiteSpace(line) && !line.TrimStart().StartsWith("#"))
                    AddDirectory(roots, line.Trim());
        return roots;
    }

    private static int ForegroundGame(HashSet<string> roots)
    {
        uint id;
        if (GetWindowThreadProcessId(GetForegroundWindow(), out id) == 0 || id == 0) return 0;
        try
        {
            using (Process process = Process.GetProcessById((int)id))
            {
                if (IsGame(process, roots)) return (int)id;
            }
        }
        catch (ArgumentException) {}
        catch (System.ComponentModel.Win32Exception) {}
        catch (InvalidOperationException) {}
        return 0;
    }

    private static bool IsGame(Process process, HashSet<string> roots)
    {
        if (Regex.IsMatch(process.ProcessName, @"^(steam|steamwebhelper|epicgameslauncher|goggalaxy|crashreporter|crashreportclient|unins\d*)$", RegexOptions.IgnoreCase))
            return false;
        string executable = process.MainModule.FileName;
        foreach (string root in roots)
            if (executable.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    private static int FindOpenGame(HashSet<string> roots)
    {
        int candidate = 0;
        DateTime latest = DateTime.MinValue;
        foreach (Process process in Process.GetProcesses())
        {
            using (process)
            try
            {
                if (process.MainWindowHandle == IntPtr.Zero || !IsGame(process, roots)) continue;
                DateTime started = process.StartTime;
                if (started > latest)
                {
                    latest = started;
                    candidate = process.Id;
                }
            }
            catch (ArgumentException) {}
            catch (System.ComponentModel.Win32Exception) {}
            catch (InvalidOperationException) {}
        }
        return candidate;
    }

    private static void Report(string message)
    {
        File.WriteAllText(Status, DateTimeOffset.Now.ToString("O") + " " + message + Environment.NewLine);
    }

    private static Process Launch(string arguments, bool redirectOutput = false)
    {
        return Process.Start(new ProcessStartInfo {
            FileName = PresentMon,
            Arguments = arguments,
            WorkingDirectory = DirectoryPath,
            UseShellExecute = false,
            RedirectStandardOutput = redirectOutput,
            CreateNoWindow = true
        });
    }

    private sealed class Recording : IDisposable
    {
        public readonly Process Process;
        private readonly Thread relay;

        public Recording(Process process, FileStream output)
        {
            Process = process;
            relay = new Thread(() => RelayOutput(output)) { IsBackground = true };
            relay.Start();
        }

        private void RelayOutput(FileStream output)
        {
            try
            {
                using (output)
                {
                    var input = Process.StandardOutput.BaseStream;
                    var buffer = new byte[4096];
                    int bytes;
                    while ((bytes = input.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        output.Write(buffer, 0, bytes);
                        output.Flush();
                    }
                }
            }
            catch (IOException)
            {
                try { if (!Process.HasExited) Process.Kill(); }
                catch (InvalidOperationException) {}
                catch (System.ComponentModel.Win32Exception) {}
            }
        }

        public void Dispose()
        {
            relay.Join();
            Process.Dispose();
        }
    }

    private static Recording Capture(int id)
    {
        // PresentMon opens its output file exclusively. Relay standard output
        // through a shared file so Meridian can read frames during recording.
        var output = new FileStream(Csv, FileMode.Create, FileAccess.Write,
            FileShare.ReadWrite | FileShare.Delete);
        try
        {
            var process = Launch("--process_id " + id +
                " --output_stdout --session_name " + SessionName +
                " --stop_existing_session --v1_metrics --no_console_stats --no_track_input --no_track_gpu" +
                " --no_track_display --timed 300 --terminate_after_timed --terminate_on_proc_exit", true);
            return new Recording(process, output);
        }
        catch
        {
            output.Dispose();
            throw;
        }
    }

    private static void StopCapture(Recording capture)
    {
        if (capture == null) return;
        Process process = capture.Process;
        try
        {
            if (!process.HasExited)
            {
                using (Process stop = Launch("--session_name " + SessionName + " --terminate_existing_session"))
                    if (!stop.WaitForExit(5000)) stop.Kill();
                if (!process.WaitForExit(5000)) process.Kill();
            }
        }
        catch (InvalidOperationException) {}
        catch (System.ComponentModel.Win32Exception) {}
        finally
        {
            if (!process.HasExited) process.Kill();
            capture.Dispose();
        }
    }

    private static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--list-game-directories")
        {
            foreach (string path in GetGameDirectories()) Console.WriteLine(path);
            return 0;
        }
        bool ownsMutex = false;
        using (var mutex = new Mutex(false, @"Local\QuartetMeridianFPSWatcher"))
        {
            try { ownsMutex = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { ownsMutex = true; }
            if (!ownsMutex) return 0;
            Recording capture = null;
            Process game = null;
            try
            {
                var roots = GetGameDirectories();
                Report("Waiting for a game. Detected " + roots.Count + " game directories.");
                int current = 0;
                DateTime retry = DateTime.MinValue;
                DateTime nextSearch = DateTime.MinValue;
                while (true)
                {
                    int next = ForegroundGame(roots);
                    if (game != null && game.HasExited)
                    {
                        game.Dispose();
                        game = null;
                        nextSearch = DateTime.MinValue;
                    }
                    // Alt-Tab and minimization do not end a game's capture.
                    if (next == 0 && game != null) next = current;
                    if (next == 0 && DateTime.UtcNow >= nextSearch)
                    {
                        next = FindOpenGame(roots);
                        nextSearch = DateTime.UtcNow.AddSeconds(15);
                    }
                    if (next != current || (next != 0 && game == null))
                    {
                        StopCapture(capture);
                        capture = null;
                        if (game != null) game.Dispose();
                        game = null;
                        if (next != 0)
                        {
                            try { game = Process.GetProcessById(next); }
                            catch (ArgumentException) { next = 0; }
                        }
                        current = next;
                        retry = DateTime.MinValue;
                        if (next == 0) Report("Waiting for a game.");
                    }
                    if (current != 0 && (capture == null || capture.Process.HasExited) && DateTime.UtcNow >= retry)
                    {
                        if (capture != null)
                        {
                            int exitCode = capture.Process.ExitCode;
                            capture.Dispose();
                            capture = null;
                            if (exitCode != 0)
                            {
                                Report("PresentMon exit " + exitCode + ". Retrying in 30 seconds.");
                                retry = DateTime.UtcNow.AddSeconds(30);
                                Thread.Sleep(1000);
                                continue;
                            }
                        }
                        capture = Capture(current);
                        Report("Recording application frame intervals for process " + current + ".");
                    }
                    Thread.Sleep(1000);
                }
            }
            catch (Exception error)
            {
                Report("Watcher stopped: " + error.Message);
                return 1;
            }
            finally
            {
                StopCapture(capture);
                if (game != null) game.Dispose();
                mutex.ReleaseMutex();
            }
        }
    }
}
