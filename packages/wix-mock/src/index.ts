import type {
  WixCatalogMode,
  WixCatalogVersionResponse,
  WixV1CreateProductRequest,
  WixV3CreateProductWithInventoryRequest,
  WorkspacePackageInfo,
} from "@salvage/types";

export const WIX_MOCK_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/wix-mock",
  ready: true,
};

export interface WixMockServerContract {
  readonly mode: WixCatalogMode;
  getCatalogVersion(): WixCatalogVersionResponse;
  acceptV1Create(payload: WixV1CreateProductRequest): Promise<void>;
  acceptV3Create(payload: WixV3CreateProductWithInventoryRequest): Promise<void>;
}

export * from "./store.js";
export * from "./router.js";
export * from "./server.js";
