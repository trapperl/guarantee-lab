"""Run the v26 and v18 workers on one host-selected, unpacked source tree.

Requires Linux, unprivileged user namespaces, util-linux unshare and libseccomp.
There is no fallback to an ordinary interpreter. Worker output is untrusted.
"""
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile


_LIMIT = 32 * 1024
_WORKERS = {
    "plain": ("v26/ordinary.py", "--worker"),
    "probe": ("v18/runner.py", "--worker"),
    "trace": ("v18/runner.py", "--trace"),
}


def _confine(snapshot):
    import ctypes as c
    import encodings
    import errno
    import resource
    import sysconfig

    # Only the trusted bootstrap runs with capabilities in the private user
    # namespace. The launcher sets mount propagation to private.
    if os.getpid() != 1 or not sys.flags.isolated or not sys.flags.no_site:
        raise RuntimeError("Missing isolated launcher")
    os.closerange(3, resource.getrlimit(resource.RLIMIT_NOFILE)[1])
    libc = c.CDLL(None, use_errno=True)
    sec = c.CDLL("libseccomp.so.2")
    sec.seccomp_init.restype = c.c_void_p

    def check(result):
        if result != 0:
            raise RuntimeError("Could not establish isolation")

    def mount(src, dest, fs, flags):
        check(libc.mount(src, dest, fs, c.c_ulong(flags), None))

    # Linux mount flags. Non-recursive binds keep nested host mounts out.
    ro, nosuid, nodev, noexec, remount, bind = 1, 2, 4, 8, 32, 4096
    restricted = nosuid | nodev | noexec
    root = os.getcwdb()
    mount(b"tmpfs", root, b"tmpfs", restricted)
    os.chdir(root)  # Enter the new mount, leaving the old cwd behind.
    stdlib = os.fsencode(sysconfig.get_path("stdlib"))
    for src, dest, flags in [(stdlib, b"runtime", nosuid | nodev),
                             (os.fsencode(snapshot), b"snapshot", restricted)]:
        os.mkdir(dest)
        mount(src, dest, None, bind)
        mount(None, dest, None, bind | remount | ro | flags)
    for folder in (b"runtime/site-packages", b"runtime/dist-packages"):
        if os.path.isdir(folder):
            mount(b"tmpfs", folder, b"tmpfs", ro | restricted)
    mount(None, b".", None, remount | ro | restricted)
    os.chroot(".")
    os.chdir("/")
    # PR_SET_NO_NEW_PRIVS and an empty Linux v3 capability set.
    check(libc.prctl(38, 1, 0, 0, 0))
    check(libc.capset((c.c_uint32 * 2)(0x20080522, 0), (c.c_uint32 * 6)()))
    for kind, limit in [(resource.RLIMIT_AS, 256 * 1024**2), (resource.RLIMIT_CPU, 2),
                        (resource.RLIMIT_FSIZE, _LIMIT), (resource.RLIMIT_CORE, 0),
                        (resource.RLIMIT_NOFILE, 32)]:
        resource.setrlimit(kind, (limit, limit))
    os.environ.clear()
    sys.path[:] = ["/runtime", "/runtime/lib-dynload"]
    # Python imports this package at startup. Its submodules must resolve
    # inside the mounted standard library after chroot, including lazy codecs.
    encodings.__path__[:] = ["/runtime/encodings"]

    # All mounts are read-only. The only output is a bounded anonymous reply
    # file and /dev/null. No sockets, process creation, exec, mount, IPC,
    # tracing, namespace changes, or other unlisted system calls.
    permitted = """
        read write close stat lstat fstat newfstatat statx lseek openat access readlink
        readlinkat getdents64 getcwd dup dup2 dup3 fcntl
        mmap munmap mprotect mremap madvise brk futex
        rt_sigaction rt_sigprocmask rt_sigreturn sigaltstack
        clock_gettime clock_nanosleep gettimeofday getrandom getpid gettid
        getuid geteuid getgid getegid prlimit64 exit exit_group
    """
    context = c.c_void_p(sec.seccomp_init(0x00050000 | errno.EPERM))
    if not context:
        raise RuntimeError("Could not initialize seccomp")
    for name in permitted.split():
        number = sec.seccomp_syscall_resolve_name(name.encode())
        if number < 0:
            raise RuntimeError("Unsupported syscall table")
        check(sec.seccomp_rule_add(context, 0x7FFF0000, number, 0))
    check(sec.seccomp_load(context))
    sec.seccomp_release(context)


def _check_tree(folder):
    # The host supplies an immutable extraction, never a live working tree.
    for entry in folder.iterdir():
        info = entry.lstat()
        if entry.name == ".git":
            raise ValueError("Unexpected checkout metadata")
        if stat.S_ISDIR(info.st_mode):
            _check_tree(entry)
        elif not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("Expected unlinked regular files")


def _child():
    source, mode = _WORKERS[sys.argv[1]]
    worker = Path(__file__).resolve().parents[1] / source
    code = compile(worker.read_bytes(), "/worker.py", "exec")
    _confine(sys.argv[2])
    _check_tree(Path("/snapshot"))
    sys.argv = ["/worker.py", mode, "/snapshot"]
    sys.orig_argv = sys.argv.copy()
    exec(code, {"__name__": "__main__", "__file__": "/worker.py"})


def _run(worker, folder, request):
    failure = dict(kind="unknown", reason="Isolated worker unavailable or failed")
    if sys.platform != "linux" or not hasattr(os, "memfd_create"):
        return failure
    try:
        data = json.dumps(request, allow_nan=False, ensure_ascii=False, separators=(",", ":")).encode()
        if len(data) > _LIMIT or worker not in _WORKERS:
            return failure
        snapshot = Path(folder).resolve(strict=True)
        if not snapshot.is_dir() or snapshot == Path("/") or Path(folder).is_symlink():
            return failure
        command = ["/usr/bin/unshare", "--user", "--map-current-user", "--keep-caps",
                   "--mount", "--propagation", "private", "--net", "--ipc", "--pid",
                   "--fork", "--kill-child", "--", sys.executable, "-I", "-B", "-S",
                   str(Path(__file__).resolve()), worker, str(snapshot)]
        with tempfile.TemporaryDirectory() as cwd, os.fdopen(os.memfd_create("reply"), "w+b") as reply:
            result = subprocess.run(command, cwd=cwd, env={}, input=data, timeout=3,
                                    stdout=reply, stderr=subprocess.DEVNULL, close_fds=True)
            if result.returncode:
                return failure
            reply.seek(0)
            value = json.loads(reply.read(_LIMIT + 1))
            return value if type(value) is dict else failure
    except subprocess.TimeoutExpired:
        return dict(kind="unknown", reason="Worker timed out")
    except (OSError, ValueError, TypeError, RuntimeError):
        return failure


def run(folder, call):
    return _run("plain", folder, call)


def run_probe(folder, probe):
    return _run("probe", folder, probe)


def run_traced(folder, probe, target):
    result = _run("trace", folder, dict(probe=probe, target=target))
    if "trace" not in result:
        return dict(observation=result, trace=dict(status="unknown", hits=0, matched=0, frames=[]))
    return result


if __name__ == "__main__":
    _child()
