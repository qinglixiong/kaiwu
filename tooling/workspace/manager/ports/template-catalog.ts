import type {
  CreateProductInput,
  CreateProductResult,
  ProductProfileInfo,
} from '../../../../platform/tools/create-product.ts';

export type { CreateProductInput, CreateProductResult, ProductProfileInfo };

/**
 * TemplateCatalog port：用例只请求模板与生成能力，不关心模板来自仓库目录还是包内只读资源。
 */
export interface TemplateCatalogPort {
  readonly listProfiles: () => readonly ProductProfileInfo[];
  readonly createProduct: (input: CreateProductInput) => Promise<CreateProductResult>;
}
