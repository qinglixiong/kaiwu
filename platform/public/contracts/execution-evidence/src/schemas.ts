/** 纯 schema 常量导出（无校验器初始化副作用），供跨契约以 `#kaiwu/execution-evidence/schemas` 复用。 */
import authorizationRecordSchemaJson from '../schemas/authorization-record.schema.json' with { type: 'json' };

export { authorizationRecordSchemaJson };
