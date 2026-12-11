import { defineModule } from "#native/module";

export interface ShareHost {
  share(
    title: string,
    text: string,
    url: string,
    files: Array<File>,
  ): Promise<boolean>;
}

export default defineModule<ShareHost>("sn.share", {});
