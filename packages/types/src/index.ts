export interface WorkspacePackageInfo {
  readonly name: string;
  readonly ready: boolean;
}

export const TYPES_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/types",
  ready: true,
};

export * from "./listing.js";
export * from "./wix.js";
export * from "./validation.js";
