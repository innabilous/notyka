// Sheet recognition off the main thread: the sensitivity slider stays smooth (174)
import { recognizeSheetNotes } from '@/services/omr/notehead-detector.service';
import { isOmrWorkerRequest, OmrWorkerResponse } from '@/services/omr/omr-worker-protocol';

self.addEventListener('message', (event: MessageEvent<unknown>) => {
	const request = event.data;
	if (!isOmrWorkerRequest(request)) return;
	let response: OmrWorkerResponse;
	try {
		response = {
			id: request.id,
			ok: true,
			result: recognizeSheetNotes(request.image, request.options),
		};
	} catch (err) {
		response = {
			id: request.id,
			ok: false,
			error: err instanceof Error ? err.message : String(err),
		};
	}
	self.postMessage(response);
});
