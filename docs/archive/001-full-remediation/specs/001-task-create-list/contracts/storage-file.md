# Contract: Task Storage File

**Feature**: `001-task-create-list` | Spec refs: C-006, C-018, C-019, C-024 to C-030, FR-018, FR-019, FR-023 to FR-029

The JSON file is an interface in its own right: operators may inspect, back up or hand-edit it. This document states exactly what TaskFlow writes, how it writes it durably, and what it accepts at startup. The protocols are described in detail in [research.md](../research.md) R-10, R-11 and R-16 to R-20.

## Location

- The path comes from `TASKFLOW_DATA_FILE`. The default is `./data/tasks.json`, resolved against the process working directory.
- If the parent directory is missing at startup, it is created one level at a time, and each new directory is made durable (C-029).

## Supported platforms and filesystems (C-026, FR-028)

| Platform | Requirement | Filesystem of the data directory |
|---|---|---|
| Linux x64 | glibc ≥ 2.28, kernel ≥ 4.18 (Node.js 26 minimums) | Local **ext4**, **XFS** or **btrfs**, with write barriers on (no `nobarrier` or `barrier=0`) |
| Windows x64 | Windows 10 22H2 (build 19045), Windows 11, or Windows Server 2019 (build 17763) and later | Local fixed **NTFS** volume |

Startup fails on any other platform (macOS included) or filesystem, and no weaker mode is offered. Unsupported filesystems include NFS, SMB, FUSE, tmpfs, overlay container layers, ext2/ext3, FAT, exFAT and ReFS (including Dev Drive). The storage device must honour cache-flush requests. On Windows, the device's "write-cache buffer flushing" must stay enabled.

## Format written by TaskFlow

- UTF-8 with no BOM, `JSON.stringify(tasks, null, 2)` followed by `\n`.
- The root is an array in commit order (oldest first). Every element has exactly the keys `id`, `title`, `createdAt`, `status`, in that order.
- `createdAt` is always in the canonical four-digit-year form `YYYY-MM-DDTHH:mm:ss.sssZ` (C-021).

```json
[
  {
    "id": "3f2b8c1e-7a4d-4e8b-9c2a-1d5e6f7a8b9c",
    "title": "Buy groceries",
    "createdAt": "2026-12-21T10:15:30.123Z",
    "status": "Pending"
  }
]
```

## Accepted at startup

The file is accepted only if every invariant in [data-model.md](../data-model.md#collection-invariants-checked-at-startup-fr-025-c-024) holds. Key order and whitespace do not matter. Array order does matter: it is the ordering tie-break.

| Situation | Behaviour |
|---|---|
| Unsupported platform or filesystem | Startup fails, exit code 1. The file is not created or touched (FR-028). |
| File missing | Crash-safe initialization (below). Startup continues. |
| File present and valid | Loaded. Its metadata reproducibility is checked, and it is made durable (startup flush). Then startup continues. |
| File unreadable (permissions, it is a directory, I/O error) | Startup fails. The process exits with code 1. The file is not touched. |
| Invalid UTF-8, a BOM, or invalid JSON syntax | Startup fails with `invalid JSON syntax`. The file is not touched. |
| Root is not an array | Startup fails with `root value must be an array`. The file is not touched. |
| Any entry breaks a rule (including an entry that is not an object, an extra `__proto__` key, or a non-canonical or expanded-year `createdAt`), or ids or titles are duplicated | Startup fails with `entry <i>: <rule>`. Nothing is loaded. The file is not touched. |
| The file's permissions, ownership or ACLs cannot be reproduced on a new file in the same directory | Startup fails (FR-029). The file is not touched. |
| The startup flush fails | Startup fails (FR-027). The file's contents are not changed. |
| *Proposed, OD-10:* the file is a symbolic link, junction or other reparse point, or has more than one hard link | Startup fails. The file is not touched. This applies once the owner confirms it. |

## Crash-safe initialization (missing file; C-029, FR-023)

1. Create any missing parent directories and make each one durable.
2. Write `[]\n` to a unique temp file (`<file>.<pid>.<random>.tmp`, exclusive create) and make it durable.
3. Install it **without overwriting**. On Linux this is a hard link to the target name followed by removing the temp name. On Windows it is a write-through handle rename with no replace flag.
4. Make the directory entry durable.
5. If a file already exists at step 3, TaskFlow removes its temp file and validates the existing file as above. **It never overwrites it.**

A crash at any point leaves the target either absent or exactly `[]\n`, never empty or partial.

## Startup flush (C-028, FR-027)

After validation, and before the service accepts any request, TaskFlow makes the file and its directory entry durable. This covers content left visible but not yet durable by a previous process that crashed. Flushing does not change the file's bytes.

## Write protocol (each create; C-025, FR-018)

1. Write the full new array to `<file>.<pid>.<random>.tmp` in the same directory.
2. Give the temp file the stored file's exact permissions, ownership and ACLs, and verify them (C-030):
   - **Linux**: owner, group and mode bits.
   - **Windows**: owner, group, DACL with its protection flag, the mandatory label, and the attributes `HIDDEN`, `SYSTEM`, `ARCHIVE` and `NOT_CONTENT_INDEXED`.
3. Make the temp file's contents durable:
   - **Linux**: `fsync`.
   - **Windows**: write-through handle plus `FlushFileBuffers`.
4. Atomically replace `<file>` with the temp file:
   - **Linux**: `rename`.
   - **Windows**: a rename with replace and POSIX semantics, issued on the write-through handle.
5. Make the replacement durable:
   - **Linux**: `fsync` of the directory.
   - **Windows**: flush the renamed file and the directory.
6. Only then update memory and respond `201`.

**Failure outcomes**

| Where it fails | Outcome | Stored file | Response | Service |
|---|---|---|---|---|
| Steps 1–3, or step 4 when the file-identity check shows the file was **not** replaced | Clean failure | Provably unchanged | `500 STORAGE_WRITE_FAILED` | Keeps running |
| Step 5, or step 4 when the identity check shows the file **was** replaced and step 5 then fails | Fatal | Old or new array; both complete and valid | `500 STORAGE_OUTCOME_UNKNOWN` | Fail-stop: queued and new requests get `503 SERVICE_UNAVAILABLE`, and the process exits with code 1 within 5 s (FR-026) |
| Step 4 with an outcome the identity check cannot classify | Fatal | As above | As above | As above |

No durability step is retried after an error. After a clean failure, TaskFlow deletes the temp file on a best-effort basis.

Stray `*.tmp` files from a crash are ignored at startup and may be deleted manually.

**Known limits** (operator guide):
- **Windows audit entries (SACL)** cannot be read without `SeSecurityPrivilege`, so they are not preserved (OD-11, proposed).
- **Linux POSIX ACLs and other extended attributes** cannot be preserved until plan.md PQ-1 is decided. Until then, do not rely on them for the data file.
- **Windows durability** rests on documented mechanisms plus the assumptions WA-1 to WA-5 (research.md R-16). It is accepted only through physical power-loss verification (C-031, SC-012).

## Concurrency

Only a single TaskFlow process may use a given file (C-020). Running two processes on the same file is unsupported and can lose writes.
