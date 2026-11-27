#define WIN32_LEAN_AND_MEAN
#include <windows.h>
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
    printf("  --revert   Remove MI_02 driver and rescan to restore HidUsb (Admin required)\n");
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

    if (opt_revert) {
        if (!dev->device_id) {
            fprintf(stderr, "Device instance ID unavailable; cannot revert via pnputil.\n");
            wdi_destroy_list(list);
            return 1;
        }
        char rm_cmd[1024];
        snprintf(rm_cmd, sizeof(rm_cmd), "pnputil.exe /remove-device \"%s\"", dev->device_id);
        int rc = run_cmd(rm_cmd);
        if (rc != 0) {
            fprintf(stderr, "pnputil /remove-device exited with code %d\n", rc);
            wdi_destroy_list(list);
            return 1;
        }
        run_cmd("pnputil.exe /scan-devices");
        printf("Reverted MI_02. Unplug and replug Dawn Pro if HidUsb does not immediately reappear.\n");
        wdi_destroy_list(list);
        return 0;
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
