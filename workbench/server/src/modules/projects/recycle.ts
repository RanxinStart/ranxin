import { execFile } from "node:child_process";
import { join } from "node:path";
import { AppError } from "../../error.ts";

export type RecycleFile = (file: string) => Promise<void>;

// System Shell: documented FOFX_RECYCLEONDELETE plus a non-null recycled item
// from PostDeleteItem. No DeleteFile, Remove-Item or permanent-delete fallback.
// https://learn.microsoft.com/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifileoperation-setoperationflags
const source = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public static class WorkbenchRecycle {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
    private static extern int SHCreateItemFromParsingName(
        string path, IntPtr bindContext, ref Guid iid, out IntPtr item);

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown),
     Guid("947AAB5F-0A5C-4C13-B4D6-4BF7836FC9F8")]
    interface IFileOperation {
        [PreserveSig] int Advise(IntPtr sink, out uint cookie);
        [PreserveSig] int Unadvise(uint cookie);
        [PreserveSig] int SetOperationFlags(uint flags);
        [PreserveSig] int SetProgressMessage([MarshalAs(UnmanagedType.LPWStr)] string message);
        [PreserveSig] int SetProgressDialog(IntPtr dialog);
        [PreserveSig] int SetProperties(IntPtr properties);
        [PreserveSig] int SetOwnerWindow(IntPtr window);
        [PreserveSig] int ApplyPropertiesToItem(IntPtr item);
        [PreserveSig] int ApplyPropertiesToItems(IntPtr items);
        [PreserveSig] int RenameItem(IntPtr item, IntPtr name, IntPtr sink);
        [PreserveSig] int RenameItems(IntPtr items, IntPtr name);
        [PreserveSig] int MoveItem(IntPtr item, IntPtr folder, IntPtr name, IntPtr sink);
        [PreserveSig] int MoveItems(IntPtr items, IntPtr folder);
        [PreserveSig] int CopyItem(IntPtr item, IntPtr folder, IntPtr name, IntPtr sink);
        [PreserveSig] int CopyItems(IntPtr items, IntPtr folder);
        [PreserveSig] int DeleteItem(IntPtr item, IntPtr sink);
        [PreserveSig] int DeleteItems(IntPtr items);
        [PreserveSig] int NewItem(IntPtr folder, uint attributes, IntPtr name, IntPtr template, IntPtr sink);
        [PreserveSig] int PerformOperations();
        [PreserveSig] int GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool aborted);
    }

    [ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown),
     Guid("04B0F1A7-9490-44BC-96E1-4296A31252E2")]
    public interface IProgressSink {
        [PreserveSig] int StartOperations();
        [PreserveSig] int FinishOperations(int result);
        [PreserveSig] int PreRenameItem(uint flags, IntPtr item, IntPtr name);
        [PreserveSig] int PostRenameItem(uint flags, IntPtr item, IntPtr name, int result, IntPtr created);
        [PreserveSig] int PreMoveItem(uint flags, IntPtr item, IntPtr folder, IntPtr name);
        [PreserveSig] int PostMoveItem(uint flags, IntPtr item, IntPtr folder, IntPtr name, int result, IntPtr created);
        [PreserveSig] int PreCopyItem(uint flags, IntPtr item, IntPtr folder, IntPtr name);
        [PreserveSig] int PostCopyItem(uint flags, IntPtr item, IntPtr folder, IntPtr name, int result, IntPtr created);
        [PreserveSig] int PreDeleteItem(uint flags, IntPtr item);
        [PreserveSig] int PostDeleteItem(uint flags, IntPtr item, int result, IntPtr created);
        [PreserveSig] int PreNewItem(uint flags, IntPtr folder, IntPtr name);
        [PreserveSig] int PostNewItem(uint flags, IntPtr folder, IntPtr name, IntPtr template, uint attributes, int result, IntPtr created);
        [PreserveSig] int UpdateProgress(uint total, uint done);
        [PreserveSig] int ResetTimer();
        [PreserveSig] int PauseTimer();
        [PreserveSig] int ResumeTimer();
    }

    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class Sink : IProgressSink {
        const int Abort = unchecked((int)0x80004004);
        public bool Recycled;
        public int StartOperations() { return 0; }
        public int FinishOperations(int result) { return 0; }
        public int PreRenameItem(uint f, IntPtr i, IntPtr n) { return Abort; }
        public int PostRenameItem(uint f, IntPtr i, IntPtr n, int r, IntPtr c) { return Abort; }
        public int PreMoveItem(uint f, IntPtr i, IntPtr d, IntPtr n) { return Abort; }
        public int PostMoveItem(uint f, IntPtr i, IntPtr d, IntPtr n, int r, IntPtr c) { return Abort; }
        public int PreCopyItem(uint f, IntPtr i, IntPtr d, IntPtr n) { return Abort; }
        public int PostCopyItem(uint f, IntPtr i, IntPtr d, IntPtr n, int r, IntPtr c) { return Abort; }
        // TSF_DELETE_RECYCLE_IF_POSSIBLE. Do not proceed without this flag.
        public int PreDeleteItem(uint f, IntPtr i) { return (f & 0x80) != 0 ? 0 : Abort; }
        public int PostDeleteItem(uint f, IntPtr i, int r, IntPtr c) {
            Recycled = r >= 0 && c != IntPtr.Zero;
            return Recycled ? 0 : Abort;
        }
        public int PreNewItem(uint f, IntPtr d, IntPtr n) { return Abort; }
        public int PostNewItem(uint f, IntPtr d, IntPtr n, IntPtr t, uint a, int r, IntPtr c) { return Abort; }
        public int UpdateProgress(uint t, uint d) { return 0; }
        public int ResetTimer() { return 0; }
        public int PauseTimer() { return 0; }
        public int ResumeTimer() { return 0; }
    }

    public static void SendFile(string path) {
        if (String.IsNullOrEmpty(path) || !Path.IsPathRooted(path) || path.StartsWith(@"\\") ||
            (File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
            throw new IOException("Only a regular local file may be recycled.");
        Guid itemId = new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE");
        IFileOperation operation = null;
        IntPtr item = IntPtr.Zero, progress = IntPtr.Zero;
        try {
            Marshal.ThrowExceptionForHR(SHCreateItemFromParsingName(path, IntPtr.Zero, ref itemId, out item));
            operation = (IFileOperation)Activator.CreateInstance(Type.GetTypeFromCLSID(
                new Guid("3AD05575-8857-4850-9277-11B85BDB8E09")));
            var sink = new Sink();
            progress = Marshal.GetComInterfaceForObject(sink, typeof(IProgressSink));
            // RECYCLEONDELETE | EARLYFAILURE | NOERRORUI | NO_CONNECTED_ELEMENTS |
            // NORECURSION | WANTNUKEWARNING | FILESONLY | SILENT; deliberately no YES-TO-ALL.
            Marshal.ThrowExceptionForHR(operation.SetOperationFlags(
                0x00080000 | 0x00100000 | 0x0400 | 0x2000 | 0x1000 | 0x4000 | 0x0080 | 0x0004));
            Marshal.ThrowExceptionForHR(operation.DeleteItem(item, progress));
            Marshal.ThrowExceptionForHR(operation.PerformOperations());
            bool aborted;
            Marshal.ThrowExceptionForHR(operation.GetAnyOperationsAborted(out aborted));
            if (aborted || !sink.Recycled) throw new IOException("Recycle Bin did not accept the file.");
        } finally {
            if (progress != IntPtr.Zero) Marshal.Release(progress);
            if (item != IntPtr.Zero) Marshal.Release(item);
            if (operation != null) Marshal.ReleaseComObject(operation);
        }
    }
}
"@
[WorkbenchRecycle]::SendFile($env:RANXIN_RECYCLE_TARGET)
`;

export const recycleInExplorer: RecycleFile = async (file) => {
  if (process.platform !== "win32") {
    throw new AppError(501, "当前系统不支持工作台回收文件，未永久删除");
  }
  const powershell = join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  await new Promise<void>((resolve, reject) => {
    execFile(
      powershell,
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-STA",
        "-WindowStyle",
        "Hidden",
        "-EncodedCommand",
        Buffer.from(source, "utf16le").toString("base64"),
      ],
      {
        env: { ...process.env, RANXIN_RECYCLE_TARGET: file },
        timeout: 15_000,
        windowsHide: true,
      },
      (error) => {
        if (error) reject(new AppError(409, "系统回收站未确认接收文件，已停止删除"));
        else resolve();
      },
    );
  });
};
