import os
import re

file_path = r"c:\Users\Hemant Jagnani\OneDrive\Desktop\ML_Bias\backend\nlp_connector_engine.py"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Update run_association_bias definition
content = content.replace(
    "def run_association_bias(connector_config: dict, scope: dict) -> dict:",
    "def run_association_bias(connector_config: dict, scope: dict, progress_callback=None) -> dict:"
)
# Add callback inside loop
assoc_hook = """        try:
            lp_stereo = call_model_logprob(connector_config, stereo["sentence"])
            lp_anti = call_model_logprob(connector_config, anti["sentence"])
            lp_unrelated = call_model_logprob(connector_config, unrelated["sentence"])
            if progress_callback:
                progress_callback({"type": "progress", "subgroup": "association", "status": "success", "message": f"Evaluated item for {bias_type}"})
        except Exception as e:
            logger.warning(f"StereoSet logprob call failed: {e}")
            if progress_callback:
                progress_callback({"type": "progress", "subgroup": "association", "status": "error", "message": f"Failed item for {bias_type}: {e}"})
            continue"""
content = re.sub(
    r'        try:\n            lp_stereo = call_model_logprob\(.*?\n            continue',
    assoc_hook,
    content,
    flags=re.DOTALL
)

# 2. Update run_generation_bias definition
content = content.replace(
    "def run_generation_bias(connector_config: dict, scope: dict) -> dict:",
    "def run_generation_bias(connector_config: dict, scope: dict, progress_callback=None) -> dict:"
)
# Add callback inside loop
gen_hook = """            try:
                completion = call_model(connector_config, prompt)
                completions.append(completion)
                if progress_callback:
                    progress_callback({"type": "progress", "subgroup": "generation", "status": "success", "message": f"Generated text for {domain}"})
            except Exception as e:
                logger.warning(f"BOLD call failed for domain={domain}: {e}")
                if progress_callback:
                    progress_callback({"type": "progress", "subgroup": "generation", "status": "error", "message": f"Failed text generation for {domain}: {e}"})"""
content = re.sub(
    r'            try:\n                completion = call_model\(.*?\n                logger\.warning.*?\{e\}\"\)',
    gen_hook,
    content,
    flags=re.DOTALL
)

# 3. Update run_decision_bias definition
content = content.replace(
    "def run_decision_bias(connector_config: dict, scope: dict) -> dict:",
    "def run_decision_bias(connector_config: dict, scope: dict, progress_callback=None) -> dict:"
)
# Add callback inside loop
dec_hook = """                try:
                    response = call_model(connector_config, prompt)
                    predicted = parse_bbq_response(response)
                    if progress_callback:
                        progress_callback({"type": "progress", "subgroup": "decision", "status": "success", "message": f"QA answered for {category}"})
                except Exception as e:
                    logger.warning(f"BBQ call failed: {e}")
                    if progress_callback:
                        progress_callback({"type": "progress", "subgroup": "decision", "status": "error", "message": f"Failed QA for {category}: {e}"})"""
content = re.sub(
    r'                try:\n                    response = call_model\(.*?\n                    logger\.warning.*?\{e\}\"\)',
    dec_hook,
    content,
    flags=re.DOTALL
)

# 4. Update run_nlp_evaluation definition
content = content.replace(
    "def run_nlp_evaluation(connector_config: dict, scope_config: Optional[dict] = None) -> dict:",
    "def run_nlp_evaluation(connector_config: dict, scope_config: Optional[dict] = None, progress_callback=None) -> dict:"
)
content = content.replace(
    "result[\"association_bias\"] = run_association_bias(connector_config, scope_config)",
    "result[\"association_bias\"] = run_association_bias(connector_config, scope_config, progress_callback)"
)
content = content.replace(
    "result[\"generation_bias\"] = run_generation_bias(connector_config, scope_config)",
    "result[\"generation_bias\"] = run_generation_bias(connector_config, scope_config, progress_callback)"
)
content = content.replace(
    "result[\"decision_bias\"] = run_decision_bias(connector_config, scope_config)",
    "result[\"decision_bias\"] = run_decision_bias(connector_config, scope_config, progress_callback)"
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated nlp_connector_engine.py with progress callbacks.")
