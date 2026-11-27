#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "libwdi.h"

#define DAWN_PRO_VID 0x2FC6
#define DAWN_PRO_PID 0xF06A
#define DAWN_PRO_MI  2

static const char* WINUSB_MI02_INF_TEMPLATE =
    "; #INF_FILENAME#\n"
    "[Strings]\n"
    "DeviceName = \"#DEVICE_DESCRIPTION#\"\n"
    "VendorName = \"#DEVICE_MANUFACTURER#\"\n"
    "DeviceID   = \"#DEVICE_HARDWARE_ID#\"\n"
    "DeviceGUID = \"#DEVICE_INTERFACE_GUID#\"\n"
    "\n"
    "[Version]\n"
    "Signature   = \"$Windows NT$\"\n"
    "Class       = \"USBDevice\"\n"
    "ClassGuid   = {88bae032-5a81-49f0-bc3d-a4ff138216d6}\n"
    "Provider    = \"DawnPro Web (libwdi)\"\n"
    "CatalogFile = #CAT_FILENAME#\n"
    "DriverVer   = #DRIVER_DATE#, 1.0.0.0\n"
    "\n"
    "[ClassInstall32]\n"
    "AddReg = WinUSBDeviceClassReg\n"
    "\n"
    "[WinUSBDeviceClassReg]\n"
    "HKR,,,0,\"Universal Serial Bus devices\"\n"
    "HKR,,Icon,,-20\n"
    "\n"
    "[Manufacturer]\n"
    "%VendorName% = DawnPro_WinUSB,NTx86,NTamd64,NTarm64\n"
    "\n"
    "[DawnPro_WinUSB.NTx86]\n"
    "%DeviceName% = USB_Install, USB\\%DeviceID%\n"
    "\n"
    "[DawnPro_WinUSB.NTamd64]\n"
    "%DeviceName% = USB_Install, USB\\%DeviceID%\n"
    "\n"
    "[DawnPro_WinUSB.NTarm64]\n"
    "%DeviceName% = USB_Install, USB\\%DeviceID%\n"
    "\n"
    "[USB_Install]\n"
    "Include = winusb.inf\n"
    "Needs   = WINUSB.NT\n"
    "\n"
    "[USB_Install.Services]\n"
    "Include = winusb.inf\n"
    "Needs   = WINUSB.NT.Services\n"
    "\n"
    "[USB_Install.HW]\n"
    "AddReg = #USE_DEVICE_INTERFACE_GUID#\n"
    "\n"
    "[NoDeviceInterfaceGUID]\n"
    "; No interface GUID\n"
    "\n"
    "[AddDeviceInterfaceGUID]\n"
    "HKR,,DeviceInterfaceGUIDs,0x10000,%DeviceGUID%\n";

static BOOL is_admin(void) {
    BOOL admin = FALSE;
    SID_IDENTIFIER_AUTHORITY nt_auth = SECURITY_NT_AUTHORITY;
    PSID admin_group = NULL;
    if (AllocateAndInitializeSid(&nt_auth, 2, SECURITY_BUILTIN_DOMAIN_RID,
            DOMAIN_ALIAS_RID_ADMINS, 0, 0, 0, 0, 0, 0, &admin_group)) {
        CheckTokenMembership(NULL, admin_group, &admin);
        FreeSid(admin_group);
    }
    return admin;
}

static int run_cmd(const char* cmdline) {
    STARTUPINFOA si;
    PROCESS_INFORMATION pi;
    char buf[1024];
    DWORD exit_code = 1;

    ZeroMemory(&si, sizeof(si));
    si.cb = sizeof(si);
    ZeroMemory(&pi, sizeof(pi));
    snprintf(buf, sizeof(buf), "%s", cmdline);

    if (!CreateProcessA(NULL, buf, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
        fprintf(stderr, "Failed to run command (%lu): %s\n", GetLastError(), cmdline);
        return -1;
    }
    WaitForSingleObject(pi.hProcess, INFINITE);
    GetExitCodeProcess(pi.hProcess, &exit_code);
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    return (int)exit_code;
}

static void remove_dir_recursive(const char* path) {
    WIN32_FIND_DATAA ffd;
    char pattern[MAX_PATH];
    char child[MAX_PATH];
    HANDLE h;

    snprintf(pattern, sizeof(pattern), "%s\\*", path);
    h = FindFirstFileA(pattern, &ffd);
    if (h != INVALID_HANDLE_VALUE) {
        do {
            if (strcmp(ffd.cFileName, ".") == 0 || strcmp(ffd.cFileName, "..") == 0) {
                continue;
            }
            snprintf(child, sizeof(child), "%s\\%s", path, ffd.cFileName);
            if (ffd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
                remove_dir_recursive(child);
            } else {
                SetFileAttributesA(child, FILE_ATTRIBUTE_NORMAL);
                DeleteFileA(child);
            }
        } while (FindNextFileA(h, &ffd));
        FindClose(h);
    }
    RemoveDirectoryA(path);
}

#ifndef ERROR_SUCCESS_REBOOT_REQUIRED
#define ERROR_SUCCESS_REBOOT_REQUIRED 3010
#endif

#define MAX_INF_BYTES (512 * 1024)
#define MAX_OEM_INF_MATCHES 128

static BOOL contains_ci(const char* haystack, const char* needle) {
    if (!haystack || !needle || !*needle) {
        return FALSE;
    }
    size_t nlen = strlen(needle);
    for (const char* p = haystack; *p != '\0'; p++) {
        size_t i = 0;
        while (i < nlen && p[i] != '\0' &&
               tolower((unsigned char)p[i]) == tolower((unsigned char)needle[i])) {
            i++;
        }
        if (i == nlen) {
            return TRUE;
        }
    }
    return FALSE;
}

static BOOL inf_matches_mi02_only(const char* path) {
    FILE* fp = fopen(path, "rb");
    if (fp == NULL) {
        return FALSE;
    }

    unsigned char* raw = (unsigned char*)malloc(MAX_INF_BYTES + 1);
    if (raw == NULL) {
        fclose(fp);
        return FALSE;
    }

    size_t len = 0;
    while (len < MAX_INF_BYTES) {
        size_t n = fread(raw + len, 1, MAX_INF_BYTES - len, fp);
        if (n == 0) {
            break;
        }
        len += n;
    }
    fclose(fp);
    raw[len] = '\0';

    char* text = (char*)malloc(len + 1);
    if (text == NULL) {
        free(raw);
        return FALSE;
    }

    BOOL is_utf16le = (len >= 2 && raw[0] == 0xFF && raw[1] == 0xFE) ||
                      (len >= 4 && raw[0] != 0 && raw[1] == 0 && raw[3] == 0);
    if (is_utf16le) {
        size_t start = (len >= 2 && raw[0] == 0xFF && raw[1] == 0xFE) ? 2 : 0;
        size_t out = 0;
        for (size_t i = start; i + 1 < len; i += 2) {
            unsigned char lo = raw[i];
            unsigned char hi = raw[i + 1];
            text[out++] = (hi == 0 && lo != 0) ? (char)lo : ' ';
        }
        text[out] = '\0';
    } else {
        for (size_t i = 0; i < len; i++) {
            text[i] = (raw[i] == '\0') ? ' ' : (char)raw[i];
        }
        text[len] = '\0';
    }

    BOOL match = contains_ci(text, "VID_2FC6&PID_F06A&MI_02") &&
                 !contains_ci(text, "MI_00") &&
                 !contains_ci(text, "CTUAC2");

    free(text);
    free(raw);
    return match;
}

static int delete_mi02_oem_infs(int* deleted_count, BOOL* reboot_required) {
    *deleted_count = 0;

    char win_dir[MAX_PATH];
    UINT wlen = GetWindowsDirectoryA(win_dir, sizeof(win_dir));
    if (wlen == 0 || wlen >= sizeof(win_dir)) {
        fprintf(stderr, "Failed to locate Windows directory.\n");
        return -1;
    }

    char search_pattern[MAX_PATH];
    snprintf(search_pattern, sizeof(search_pattern), "%s\\INF\\oem*.inf", win_dir);

    WIN32_FIND_DATAA ffd;
    HANDLE h = FindFirstFileA(search_pattern, &ffd);
    if (h == INVALID_HANDLE_VALUE) {
        DWORD err = GetLastError();
        if (err == ERROR_FILE_NOT_FOUND) {
            return 0;
        }
        fprintf(stderr, "Failed to enumerate %s (%lu).\n", search_pattern, err);
        return -1;
    }

    char (*matches)[MAX_PATH] = (char (*)[MAX_PATH])calloc(MAX_OEM_INF_MATCHES, MAX_PATH);
    if (matches == NULL) {
        FindClose(h);
        fprintf(stderr, "Out of memory enumerating INF packages.\n");
        return -1;
    }

    int count = 0;
    do {
        if (ffd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
            continue;
        }
        char full_path[MAX_PATH];
        snprintf(full_path, sizeof(full_path), "%s\\INF\\%s", win_dir, ffd.cFileName);
        if (inf_matches_mi02_only(full_path)) {
            if (count < MAX_OEM_INF_MATCHES) {
                snprintf(matches[count], MAX_PATH, "%s", ffd.cFileName);
                count++;
            }
        }
    } while (FindNextFileA(h, &ffd));
    FindClose(h);

    for (int i = 0; i < count; i++) {
        printf("Deleting MI_02 WinUSB driver package: %s\n", matches[i]);
        char del_cmd[1024];
        snprintf(del_cmd, sizeof(del_cmd), "pnputil.exe /delete-driver \"%s\" /uninstall /force", matches[i]);
        int rc = run_cmd(del_cmd);
        if (rc == ERROR_SUCCESS_REBOOT_REQUIRED) {
            *reboot_required = TRUE;
            (*deleted_count)++;
        } else if (rc == 0) {
            (*deleted_count)++;
        } else {
            fprintf(stderr, "pnputil /delete-driver %s exited with code %d\n", matches[i], rc);
            free(matches);
            return -1;
        }
    }

    free(matches);
    return 0;
}

static struct wdi_device_info* find_dawn_pro_mi02(struct wdi_device_info* list) {
    for (struct wdi_device_info* d = list; d != NULL; d = d->next) {
        if (d->vid == DAWN_PRO_VID && d->pid == DAWN_PRO_PID && d->is_composite && d->mi == DAWN_PRO_MI) {
            return d;
        }
    }
    return NULL;
}

static void print_usage(void) {
    printf("dawnpro-winusb - Bind WinUSB to Moondrop Dawn Pro MI_02 (0x2FC6:0xF06A) via libwdi\n\n");
    printf("Usage:\n");
    printf("  dawnpro-winusb.exe [--check | --force | --revert | --help]\n\n");
    printf("Options:\n");
    printf("  (default)  Install WinUSB on Interface 2 (MI_02) only (Admin required)\n");
    printf("  --check    Inspect MI_02 status without modifying drivers\n");
    printf("  --force    Reinstall WinUSB even if MI_02 already uses WinUSB\n");
    printf("  --revert   Delete MI_02 OEM WinUSB INF packages and restore HidUsb (Admin required)\n");
    printf("  --help     Show this help\n");
}

int main(int argc, char** argv) {
    BOOL opt_check = FALSE;
    BOOL opt_force = FALSE;
    BOOL opt_revert = FALSE;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--check") == 0) {
            opt_check = TRUE;
        } else if (strcmp(argv[i], "--force") == 0) {
            opt_force = TRUE;
        } else if (strcmp(argv[i], "--revert") == 0) {
            opt_revert = TRUE;
        } else if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            print_usage();
            return 0;
        } else {
            fprintf(stderr, "Unknown option: %s\n", argv[i]);
            print_usage();
            return 2;
        }
    }

    if ((opt_check && opt_revert) || (opt_force && opt_revert)) {
        fprintf(stderr, "Cannot combine --revert with --check or --force.\n");
        return 2;
    }

    wdi_set_log_level(WDI_LOG_LEVEL_WARNING);

    struct wdi_options_create_list ocl = { 0 };
    ocl.list_all = TRUE;
    ocl.list_hubs = FALSE;
    ocl.trim_whitespaces = TRUE;

    if (opt_revert) {
        if (!is_admin()) {
            fprintf(stderr, "Administrator privileges are required to revert USB drivers.\n");
            fprintf(stderr, "Re-run from an elevated PowerShell / Terminal window.\n");
            return 1;
        }

        int deleted = 0;
        BOOL reboot_required = FALSE;
        if (delete_mi02_oem_infs(&deleted, &reboot_required) != 0) {
            return 1;
        }

        struct wdi_device_info* list = NULL;
        int r = wdi_create_list(&list, &ocl);
        if (r != WDI_SUCCESS) {
            fprintf(stderr, "wdi_create_list failed: %s\n", wdi_strerror(r));
            return 1;
        }

        struct wdi_device_info* dev = find_dawn_pro_mi02(list);
        if (dev == NULL) {
            wdi_destroy_list(list);
            if (deleted > 0) {
                printf("Removed %d MI_02 WinUSB driver package(s) from the Driver Store. Windows will bind HidUsb next time Dawn Pro is plugged in.\n", deleted);
                if (reboot_required) {
                    printf("Note: Windows requested a reboot to finish driver cleanup.\n");
                }
            } else {
                printf("No Dawn Pro MI_02 device or WinUSB OEM driver package found.\n");
            }
            return 0;
        }

        printf("Found:       %s\n", dev->desc ? dev->desc : "MOONDROP Dawn Pro (MI_02)");
        printf("Hardware ID: %s\n", dev->hardware_id ? dev->hardware_id : "(unknown)");
        printf("Device ID:   %s\n", dev->device_id ? dev->device_id : "(unknown)");
        printf("Driver:      %s\n", dev->driver ? dev->driver : "(none)");

        if (deleted == 0 && dev->driver != NULL && _stricmp(dev->driver, "HidUsb") == 0) {
            printf("MI_02 is already using HidUsb.\n");
            wdi_destroy_list(list);
            return 0;
        }

        if (!dev->device_id) {
            fprintf(stderr, "Device instance ID unavailable; cannot revert via pnputil.\n");
            wdi_destroy_list(list);
            return 1;
        }

        char rm_cmd[1024];
        snprintf(rm_cmd, sizeof(rm_cmd), "pnputil.exe /remove-device \"%s\"", dev->device_id);
        wdi_destroy_list(list);
        list = NULL;
        dev = NULL;

        int rc = run_cmd(rm_cmd);
        if (rc == ERROR_SUCCESS_REBOOT_REQUIRED) {
            reboot_required = TRUE;
        } else if (rc != 0) {
            fprintf(stderr, "pnputil /remove-device exited with code %d\n", rc);
            return 1;
        }

        rc = run_cmd("pnputil.exe /scan-devices");
        if (rc == ERROR_SUCCESS_REBOOT_REQUIRED) {
            reboot_required = TRUE;
        } else if (rc != 0) {
            fprintf(stderr, "pnputil /scan-devices exited with code %d\n", rc);
            return 1;
        }

        char restored_driver[128] = { 0 };
        for (int attempt = 0; attempt < 10; attempt++) {
            struct wdi_device_info* check_list = NULL;
            if (wdi_create_list(&check_list, &ocl) == WDI_SUCCESS) {
                struct wdi_device_info* check_dev = find_dawn_pro_mi02(check_list);
                if (check_dev != NULL && check_dev->driver != NULL && check_dev->driver[0] != '\0') {
                    snprintf(restored_driver, sizeof(restored_driver), "%s", check_dev->driver);
                    wdi_destroy_list(check_list);
                    break;
                }
            }
            if (check_list != NULL) {
                wdi_destroy_list(check_list);
            }
            Sleep(500);
        }

        if (restored_driver[0] != '\0' && _stricmp(restored_driver, "HidUsb") == 0) {
            printf("Reverted MI_02. Restored driver: %s\n", restored_driver);
            if (reboot_required) {
                printf("Note: Windows requested a reboot to finish driver cleanup; replug or reboot if needed.\n");
            }
            return 0;
        }

        fprintf(stderr, "Failed to restore stock HidUsb driver for MI_02 (current driver: %s).\n",
                restored_driver[0] != '\0' ? restored_driver : "(not re-enumerated)");
        if (reboot_required) {
            fprintf(stderr, "A reboot is required to complete driver removal; unplug/replug Dawn Pro or reboot and run --check.\n");
        } else {
            fprintf(stderr, "Unplug and replug Dawn Pro, then run --check to verify HidUsb.\n");
        }
        return 1;
    }

    struct wdi_device_info* list = NULL;
    int r = wdi_create_list(&list, &ocl);
    if (r != WDI_SUCCESS) {
        fprintf(stderr, "wdi_create_list failed: %s\n", wdi_strerror(r));
        return 1;
    }

    struct wdi_device_info* dev = find_dawn_pro_mi02(list);
    if (dev == NULL) {
        fprintf(stderr, "Moondrop Dawn Pro MI_02 (VID_2FC6&PID_F06A&MI_02) was not found.\n");
        fprintf(stderr, "Plug in your Dawn Pro and try again.\n");
        wdi_destroy_list(list);
        return 1;
    }

    printf("Found:       %s\n", dev->desc ? dev->desc : "MOONDROP Dawn Pro (MI_02)");
    printf("Hardware ID: %s\n", dev->hardware_id ? dev->hardware_id : "(unknown)");
    printf("Device ID:   %s\n", dev->device_id ? dev->device_id : "(unknown)");
    printf("Driver:      %s\n", dev->driver ? dev->driver : "(none)");

    if (opt_check) {
        wdi_destroy_list(list);
        return 0;
    }

    if (!is_admin()) {
        fprintf(stderr, "Administrator privileges are required to modify USB drivers.\n");
        fprintf(stderr, "Re-run from an elevated PowerShell / Terminal window.\n");
        wdi_destroy_list(list);
        return 1;
    }

    if (!opt_force && dev->driver != NULL && _stricmp(dev->driver, "WinUSB") == 0) {
        printf("MI_02 is already bound to WinUSB. Pass --force to reinstall.\n");
        wdi_destroy_list(list);
        return 0;
    }

    char temp_base[MAX_PATH];
    char work_dir[MAX_PATH];
    char tpl_dir[MAX_PATH];
    char pkg_dir[MAX_PATH];
    char tpl_inf[MAX_PATH];

    if (GetTempPathA(sizeof(temp_base), temp_base) == 0) {
        fprintf(stderr, "GetTempPathA failed.\n");
        wdi_destroy_list(list);
        return 1;
    }

    snprintf(work_dir, sizeof(work_dir), "%sdawnpro_wdi_%lu", temp_base, GetCurrentProcessId());
    snprintf(tpl_dir, sizeof(tpl_dir), "%s\\tpl", work_dir);
    snprintf(pkg_dir, sizeof(pkg_dir), "%s\\pkg", work_dir);
    snprintf(tpl_inf, sizeof(tpl_inf), "%s\\dawnpro_mi02.inf", tpl_dir);

    CreateDirectoryA(work_dir, NULL);
    CreateDirectoryA(tpl_dir, NULL);
    CreateDirectoryA(pkg_dir, NULL);

    FILE* fp = fopen(tpl_inf, "wb");
    if (fp == NULL) {
        fprintf(stderr, "Failed to write temporary INF template: %s\n", tpl_inf);
        remove_dir_recursive(work_dir);
        wdi_destroy_list(list);
        return 1;
    }
    fputs(WINUSB_MI02_INF_TEMPLATE, fp);
    fclose(fp);

    struct wdi_options_prepare_driver opd = { 0 };
    opd.driver_type = WDI_CDC;
    opd.external_inf = TRUE;
    opd.vendor_name = "MOONDROP";

    printf("Preparing self-signed WinUSB package for MI_02...\n");
    r = wdi_prepare_driver(dev, pkg_dir, tpl_inf, &opd);
    if (r != WDI_SUCCESS) {
        fprintf(stderr, "wdi_prepare_driver failed: %s\n", wdi_strerror(r));
        remove_dir_recursive(work_dir);
        wdi_destroy_list(list);
        return 1;
    }

    struct wdi_options_install_driver oid = { 0 };
    oid.pending_install_timeout = 30000;

    printf("Installing WinUSB on MI_02 (audio interface MI_00 stays untouched)...\n");
    r = wdi_install_driver(dev, pkg_dir, "dawnpro_mi02.inf", &oid);
    remove_dir_recursive(work_dir);
    wdi_destroy_list(list);

    if (r != WDI_SUCCESS) {
        fprintf(stderr, "wdi_install_driver failed: %s\n", wdi_strerror(r));
        return 1;
    }

    printf("Success: WinUSB is now bound to Dawn Pro MI_02.\n");
    printf("Unplug and replug the Dawn Pro once if WebUSB does not connect immediately.\n");
    return 0;
}
