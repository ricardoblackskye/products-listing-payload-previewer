import { DB_PACKAGE_INFO } from "@salvage/db";
import type { WorkspacePackageInfo } from "@salvage/types";
import { UI_PACKAGE_INFO } from "@salvage/ui";

export const STOREFRONT_APP_INFO: WorkspacePackageInfo = {
  name: "@salvage/storefront",
  ready: DB_PACKAGE_INFO.ready && UI_PACKAGE_INFO.ready,
};
