"""A ComfyUI client over stdlib urllib (ported from lasttake's comfy.py, same owner).

The daemon starts ComfyUI on its own port for the narrate step (core narration/comfy.ts) and
stops it after, so WhisperX gets the graphics card back. Its only network use is that local
ComfyUI (docs/plans/2026-11-17-phase-16-narration-formats.md).
"""

import json
import time
import uuid
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from snipster_worker.protocol import WorkerError


def call(
    server: str, path: str, body: bytes | None = None, content_type: str = "application/json"
) -> bytes:
    headers = {"Content-Type": content_type} if body else {}
    try:
        with urlopen(Request(server + path, body, headers), timeout=60) as response:
            return response.read()
    except HTTPError as error:
        detail = error.read().decode()
        message = f"ComfyUI at {server} answered {path} with {error.code}: {detail}"
        raise WorkerError(message) from error
    except URLError as error:
        raise WorkerError(f"ComfyUI is not running at {server} ({error.reason})") from error


def upload(server: str, file: Path) -> str:
    """Puts `file` in ComfyUI's input folder, under its own name, for a Load node to read."""
    boundary = uuid.uuid4().hex
    head = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n'
        f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{file.name}"\r\n'
        "Content-Type: application/octet-stream\r\n\r\n"
    )
    body = head.encode() + file.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    reply = call(server, "/upload/image", body, f"multipart/form-data; boundary={boundary}")
    return json.loads(reply)["name"]


def node(class_type: str, **inputs: object) -> dict[str, object]:
    return {"class_type": class_type, "inputs": inputs}


def _finished(server: str, prompt_id: str, timeout_s: float) -> dict[str, Any]:
    # A prompt shows up in its history only once it has finished, failed or been interrupted.
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        history = json.loads(call(server, f"/history/{prompt_id}"))
        if prompt_id in history:
            return history[prompt_id]
        time.sleep(1)
    # Otherwise ComfyUI carries on with it, holding the GPU from the next job.
    call(server, "/interrupt", json.dumps({"prompt_id": prompt_id}).encode())
    raise WorkerError(f"ComfyUI at {server} did not finish prompt {prompt_id} in {timeout_s} s")


class PromptFailedError(WorkerError):
    """A prompt ComfyUI ran and failed; `exception_message` is the failing node's own error."""

    def __init__(self, what: str, messages: list[Any]) -> None:
        errors = [details for kind, details in messages if kind == "execution_error"]
        if errors:
            # The node's exception alone: the inputs beside it can be megabytes of tokenizer.
            error = errors[0]
            self.exception_message: str = error.get("exception_message", "")
            failed = " ".join(error.get(key, "") for key in ("node_type", "exception_type"))
            cause = f"{failed.strip()}: {self.exception_message}"
        else:
            self.exception_message = ""
            cause = json.dumps(messages)
        super().__init__(f"ComfyUI failed to {what}: {cause}")


def run(server: str, workflow: dict[str, object], timeout_s: float, what: str) -> dict[str, Any]:
    """Runs `workflow` and gives its `save` node's outputs."""
    body = json.dumps({"prompt": workflow}).encode()
    prompt_id = json.loads(call(server, "/prompt", body))["prompt_id"]
    entry = _finished(server, prompt_id, timeout_s)
    status = entry["status"]
    if status["status_str"] != "success":
        raise PromptFailedError(what, status["messages"])
    return entry["outputs"]["save"]


def free(server: str) -> None:
    """Has ComfyUI unload every model, so the graphics card is free for WhisperX."""
    call(server, "/free", json.dumps({"unload_models": True, "free_memory": True}).encode())


def fetch(server: str, file: dict[str, str]) -> bytes:
    """The bytes of a file a save node wrote."""
    return call(server, "/view?" + urlencode(file))
