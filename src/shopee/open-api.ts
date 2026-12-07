export class ShopeeOpenApiError extends Error {
  readonly code = "not_implemented";

  constructor() {
    super("shopee_open_api_not_implemented");
    this.name = "ShopeeOpenApiError";
  }
}

export interface ShopeeOpenApi {
  readonly id: "shopee-open-api";
  generateShortLink(input: { originLink: string }): Promise<{ url: string }>;
}

export class ShopeeOpenApiUnavailable implements ShopeeOpenApi {
  readonly id = "shopee-open-api" as const;

  generateShortLink(_input: { originLink: string }): Promise<{ url: string }> {
    return Promise.reject(new ShopeeOpenApiError());
  }
}

export function createShopeeOpenApi(): ShopeeOpenApi {
  return new ShopeeOpenApiUnavailable();
}
