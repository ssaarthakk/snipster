# huggingface_hub's signatures have untyped dicts, and the ML group isn't installed in CI, so this
# file is checked like the ML wrappers.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
import json
from pathlib import Path

import pytest

from snipster_worker.audio_events import GROUPS, MODEL

# The ML group is not installed in CI; locally this reads only the model's config.
pytest.importorskip("huggingface_hub")
from huggingface_hub import hf_hub_download


def test_every_group_class_is_a_label_of_the_model() -> None:
    config = json.loads(Path(hf_hub_download(MODEL, "config.json")).read_text("utf-8"))
    labels = config["label2id"]
    assert [name for names in GROUPS.values() for name in names if name not in labels] == []
