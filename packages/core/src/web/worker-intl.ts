import { installIntl, scriptPayload } from "#intl";
import { settings } from "./worker-host.ts";

if (settings.intl) installIntl(scriptPayload(settings.runtime));
