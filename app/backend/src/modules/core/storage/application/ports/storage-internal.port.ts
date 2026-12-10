import {
  BatchConfirmUploadReq,
  BatchPresignItemReq,
  BatchPresignUploadReq,
  DeleteFolderSubPrefixesReq,
} from '../../dtos/req.dto';
import {
  BatchConfirmUploadRes,
  BatchPresignUploadRes,
  DeleteFolderSubPrefixesRes,
} from '../../dtos/res.dto';

export {
  BatchConfirmUploadReq,
  BatchPresignItemReq,
  BatchPresignUploadReq,
  DeleteFolderSubPrefixesReq,
  BatchConfirmUploadRes,
  BatchPresignUploadRes,
  DeleteFolderSubPrefixesRes,
};

export const STORAGE_INTERNAL_CONTRACT = Symbol('STORAGE_INTERNAL_CONTRACT');

export interface StorageInternalContract {
  batchPresignUpload(
    input: BatchPresignUploadReq,
  ): Promise<BatchPresignUploadRes>;
  batchConfirmUpload(
    input: BatchConfirmUploadReq,
  ): Promise<BatchConfirmUploadRes>;
  deleteFolderSubPrefixes(
    input: DeleteFolderSubPrefixesReq,
  ): Promise<DeleteFolderSubPrefixesRes>;
}

export const MockStorageInternalContract: StorageInternalContract = {
  batchPresignUpload: async (input) =>
    BatchPresignUploadRes.of(
      input.folderKey,
      input.nodeId,
      new Date(0).toISOString(),
      [],
    ),
  batchConfirmUpload: async (input) =>
    BatchConfirmUploadRes.of(
      input.folderKey,
      input.nodeId,
      true,
      input.keys.length,
      0,
      [],
    ),
  deleteFolderSubPrefixes: async (input) =>
    DeleteFolderSubPrefixesRes.of(input.folderKey, input.nodeId, 0, 0),
};
