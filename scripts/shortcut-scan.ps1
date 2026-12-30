if (-not (Test-Path function:Import-CachedType)) { . "$PSScriptRoot\type-cache.ps1" }
if (-not ('ShortcutScan' -as [type])) {
Import-CachedType @"
using System;
using System.Collections.Generic;
using System.IO;

public static class ShortcutScan {
    public static string[] Find(string[] roots) {
        var found = new List<string>();
        foreach (var root in roots) {
            var pending = new Stack<string>();
            pending.Push(root);
            while (pending.Count > 0) {
                var files = new List<string>();
                var dirs = new List<string>();
                try {
                    foreach (var entry in new DirectoryInfo(pending.Pop()).EnumerateFileSystemInfos()) {
                        if ((entry.Attributes & FileAttributes.Hidden) != 0) continue;
                        if (entry is DirectoryInfo) {
                            if ((entry.Attributes & FileAttributes.ReparsePoint) == 0) dirs.Add(entry.FullName);
                        } else if (string.Equals(entry.Extension, ".lnk", StringComparison.OrdinalIgnoreCase)) {
                            files.Add(entry.FullName);
                        }
                    }
                } catch (UnauthorizedAccessException) {
                } catch (IOException) {
                }
                files.Sort(StringComparer.OrdinalIgnoreCase);
                dirs.Sort(StringComparer.OrdinalIgnoreCase);
                found.AddRange(files);
                for (int i = dirs.Count - 1; i >= 0; i--) pending.Push(dirs[i]);
            }
        }
        return found.ToArray();
    }
}
"@
}
