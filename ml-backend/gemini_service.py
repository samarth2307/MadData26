"""
Clinical AI — via OpenRouter (google/gemini-2.0-flash-001)
"""
from openai import OpenAI
import os, json, time
from dotenv import load_dotenv

load_dotenv()

MODEL = "google/gemini-2.0-flash-001"

_client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=os.getenv("OPENROUTER_API_KEY"),
)

_SYSTEM = (
    "You are a board-certified neurosurgeon and neurologist. "
    "Respond ONLY with valid JSON — no markdown fences, no prose before or after."
)

_PROMPT = """\
Patient: age {age}, procedure: {procedure}, indication: {reason}.
Target resection: {hemisphere} {region} (normalized coords x={cx:.2f} y={cy:.2f} z={cz:.2f}).

Generate a medically accurate JSON response for THIS SPECIFIC region and patient. Every value must reflect the actual anatomy and function of "{region}". Do not use generic defaults.

{{
  "removalSummary": {{
    "affectedRegions": ["<2-4 specific tracts/areas directly adjacent to {region}>"],
    "preservedRegions": ["<2-3 areas that will be preserved given approach>"],
    "eloquentCortex": <true or false — is {region} eloquent cortex?>
  }},
  "neurologicalDeficits": {{
    "motor":    {{"affected": <true/false based on {region} proximity to motor cortex>, "description": "<specific to {region}>", "severity": "<SEVERE|MODERATE|MILD|NONE>", "bodyParts": ["<relevant body part or none>"]}},
    "sensory":  {{"affected": <true/false>, "description": "<specific to {region}>", "severity": "<SEVERE|MODERATE|MILD|NONE>"}},
    "cognitive":{{"affected": <true/false>, "functions": ["<specific functions of {region}>"], "description": "<specific>", "severity": "<SEVERE|MODERATE|MILD|NONE>"}},
    "language": {{"affected": <true if {hemisphere} is dominant and {region} is language-related, else false>, "type": "<expressive|receptive|mixed|none>", "description": "<specific>", "severity": "<SEVERE|MODERATE|MILD|NONE>"}}
  }},
  "functionalImpact": {{
    "mobility": "<specific prediction>", "independence": "<percentage based on deficits>",
    "communication": "<specific prediction>", "cognition": "<specific prediction>",
    "overallQualityOfLife": "<percentage>"
  }},
  "surgicalApproach": {{
    "recommendedApproach": "<choose the most appropriate: awake craniotomy / asleep craniotomy / transsylvian / suboccipital / endoscopic / stereotactic — based on {region} location and eloquence>",
    "mapping": {{"required": <true if {region} is near eloquent cortex, else false>, "methods": ["<specific mapping methods needed>"], "reason": "<specific reason for {region}>"}},
    "margins": {{"recommended": "<margin in mm appropriate for {region} and {procedure}>", "eloquentProximity": "<specific proximity description>"}}
  }},
  "risks": [
    {{"type": "<risk specific to resecting {region}>", "probability": "<realistic %>", "consequences": "<specific>", "prevention": "<specific>", "reversibility": "<fully|potentially|partially reversible|permanent>"}},
    {{"type": "<second risk>", "probability": "<realistic %>", "consequences": "<specific>", "prevention": "<specific>", "reversibility": "<classification>"}},
    {{"type": "<third risk>", "probability": "<realistic %>", "consequences": "<specific>", "prevention": "<specific>", "reversibility": "<classification>"}}
  ],
  "recoveryPrognosis": {{
    "neuroplasticity": {{"potential": "<HIGH|MODERATE|LOW based on age {age} and {region}>", "factors": ["<specific factors>"], "timeline": "<realistic timeline for {region}>"}},
    "rehabilitation":  {{"required": <true/false>, "types": ["<specific therapy types needed>"], "duration": "<realistic duration>", "expectedImprovement": "<realistic %>"}},
    "longTermOutcome": {{"bestCase": "<specific to {region}>", "worstCase": "<specific to {region}>", "mostLikely": "<specific to {region}>"}}
  }},
  "recommendations": ["<rec specific to {region} and {procedure}>", "<rec specific to age {age}>", "<follow-up rec>"]
}}"""


def analyze_brain_removal(procedure_type: str, removal_region: dict, patient_age: int, reason: str) -> dict:
    region     = removal_region.get("brainRegion", "unknown region")
    hemisphere = removal_region.get("hemisphere", "left")
    coords     = removal_region.get("coordinates", {"x": 0, "y": 0, "z": 0})

    prompt = _PROMPT.format(
        age=patient_age, procedure=procedure_type, reason=reason,
        hemisphere=hemisphere, region=region,
        cx=float(coords.get("x", 0)),
        cy=float(coords.get("y", 0)),
        cz=float(coords.get("z", 0)),
    )

    for attempt in range(3):
        try:
            response = _client.chat.completions.create(
                model=MODEL,
                messages=[
                    {"role": "system", "content": _SYSTEM},
                    {"role": "user",   "content": prompt},
                ],
                temperature=0.4,
                max_tokens=4000,
            )

            text = response.choices[0].message.content or ""
            text = text.strip().replace("```json", "").replace("```", "").strip()
            start = text.find("{")
            end = text.rfind("}") + 1
            if start != -1 and end > start:
                text = text[start:end]
            result = json.loads(text)
            print(f"[OpenRouter] OK — {region} ({procedure_type})")
            return result

        except json.JSONDecodeError as e:
            print(f"[OpenRouter] JSON parse error attempt {attempt+1}: {e}")
            if attempt < 2:
                time.sleep(1)
            else:
                return _fallback(region, hemisphere, patient_age, procedure_type)

        except Exception as e:
            print(f"[OpenRouter] Error attempt {attempt+1}: {type(e).__name__}: {e}")
            if attempt < 2:
                time.sleep(2)
            else:
                return _fallback(region, hemisphere, patient_age, procedure_type)

    return _fallback(region, hemisphere, patient_age, procedure_type)


def _fallback(region: str, hemisphere: str, patient_age: int, procedure_type: str = "tumor resection") -> dict:
    is_left = hemisphere == "left"
    is_biopsy = "biopsy" in procedure_type.lower()
    is_epilepsy = "epilepsy" in procedure_type.lower()
    eloquent = any(x in region.lower() for x in ["frontal","temporal","parietal","motor","language"])

    if is_biopsy:
        approach = "stereotactic needle biopsy"
        margins = "2-5mm needle track"
        mapping_required = False
        mapping_reason = "Minimal tissue disruption — no mapping required."
        motor_sev = "MILD" if ("frontal" in region.lower() or "motor" in region.lower()) else "NONE"
        cognitive_sev = "MILD"
        independence = "92%"
        qol = "90%"
        risks = [
            {"type": "Sampling error", "probability": "10-15%", "consequences": "Non-diagnostic tissue.", "prevention": "Image-guided targeting", "reversibility": "manageable with repeat biopsy"},
            {"type": "Hemorrhage at biopsy site", "probability": "2-5%", "consequences": "Small hematoma.", "prevention": "Coagulation screen, small-bore needle", "reversibility": "potentially reversible"},
            {"type": "Transient neurological deficit", "probability": "3-8%", "consequences": "Temporary weakness or sensory change.", "prevention": "Precise trajectory planning", "reversibility": "fully reversible"}
        ]
        rehab_duration = "2-4 weeks"
        rehab_improvement = "95%"
        best_case = "Full recovery within days. Diagnostic tissue obtained."
        worst_case = "Small permanent deficit from needle track."
        most_likely = "Complete recovery to pre-operative baseline within 1-2 weeks."
        recommendations = [
            "Stereotactic frame-based or frameless navigation for precision targeting.",
            f"Patient age {patient_age}: {'excellent recovery expected' if patient_age < 60 else 'standard post-biopsy monitoring'}.",
            "24-hour observation post-procedure with neurological checks."
        ]
    elif is_epilepsy:
        approach = "awake craniotomy with seizure mapping"
        margins = "lesionectomy + 5mm epileptogenic zone"
        mapping_required = True
        mapping_reason = "Electrocorticography required to delineate seizure focus."
        motor_sev = "MODERATE" if "frontal" in region.lower() else "MILD"
        cognitive_sev = "MODERATE"
        independence = "78%"
        qol = "75%"
        risks = [
            {"type": "Incomplete seizure control", "probability": "20-35%", "consequences": "Persistent seizures post-op.", "prevention": "ECoG-guided resection margins", "reversibility": "manageable with medication"},
            {"type": "Neurological deficit", "probability": "10-20%", "consequences": "Focal weakness or language deficit.", "prevention": "Awake mapping, staged approach", "reversibility": "potentially reversible"},
            {"type": "Memory impairment", "probability": "25-40%", "consequences": "Verbal or visual memory loss.", "prevention": "Wada test, neuropsychological baseline", "reversibility": "partially reversible"}
        ]
        rehab_duration = "3-6 months"
        rehab_improvement = "75%"
        best_case = "Seizure freedom (Engel Class I) with preserved function."
        worst_case = "Persistent seizures with new neurological deficit."
        most_likely = "Significant seizure reduction (>50%) with mild transient deficits."
        recommendations = [
            "Phase II invasive monitoring with depth electrodes before resection.",
            f"Patient age {patient_age}: {'favorable plasticity for language remapping' if patient_age < 40 else 'careful eloquent cortex preservation'}.",
            "Continue anti-epileptic drugs for minimum 2 years post-op."
        ]
    else:
        # Tumor resection (default)
        approach = "awake craniotomy" if is_left and eloquent else "asleep craniotomy"
        margins = "5-10mm oncological margin"
        mapping_required = eloquent
        mapping_reason = "Proximity to eloquent cortex requires functional boundary mapping."
        motor_sev = "MODERATE" if ("frontal" in region.lower() or "motor" in region.lower()) else "MILD"
        cognitive_sev = "MODERATE"
        independence = "70%"
        qol = "68%"
        risks = [
            {"type": "Permanent motor deficit", "probability": "25-35%", "consequences": "Contralateral weakness.", "prevention": "Motor mapping, staged resection", "reversibility": "potentially reversible"},
            {"type": "Seizure disorder", "probability": "20-30%", "consequences": "Post-operative epilepsy.", "prevention": "Prophylactic levetiracetam", "reversibility": "manageable with medication"},
            {"type": "Cognitive decline", "probability": "40-55%", "consequences": "Memory and executive impairment.", "prevention": "Neuropsychological baseline", "reversibility": "partially reversible"}
        ]
        rehab_duration = "6-18 months"
        rehab_improvement = "60-80%"
        best_case = "Near-complete recovery with intensive rehabilitation."
        worst_case = "Permanent moderate deficits affecting daily function."
        most_likely = "Partial recovery to 70-75% of pre-operative function."
        recommendations = [
            f"{'Awake craniotomy' if is_left else 'Asleep craniotomy'} with cortical stimulation mapping.",
            f"Patient age {patient_age}: {'favorable neuroplasticity' if patient_age < 50 else 'enhanced rehabilitation required'}.",
            "Anti-epileptic prophylaxis for 12 months post-op."
        ]

    return {
        "removalSummary": {
            "affectedRegions": [f"{hemisphere} {region}", "Adjacent white matter tracts"],
            "preservedRegions": ["Contralateral hemisphere", "Brainstem", "Cerebellum"],
            "eloquentCortex": eloquent
        },
        "neurologicalDeficits": {
            "motor":    {"affected": motor_sev not in ("NONE",), "description": "Contralateral motor weakness predicted." if motor_sev != "NONE" else "Motor pathways not in resection zone.", "severity": motor_sev, "bodyParts": ["Contralateral upper extremity"]},
            "sensory":  {"affected": "parietal" in region.lower(), "description": "Somatosensory processing may be altered." if "parietal" in region.lower() else "Sensory pathways preserved.", "severity": "MILD" if "parietal" in region.lower() else "NONE"},
            "cognitive":{"affected": cognitive_sev != "NONE", "functions": ["Working memory","Executive function"], "description": f"Cognitive impact expected for {procedure_type}.", "severity": cognitive_sev},
            "language": {"affected": is_left and any(x in region.lower() for x in ["frontal","temporal"]), "type": "expressive" if "frontal" in region.lower() else "none", "description": "Language pathways at risk." if is_left else "Right hemisphere — language preserved.", "severity": "MODERATE" if (is_left and not is_biopsy) else "NONE"}
        },
        "functionalImpact": {"mobility": "Minimal disruption." if is_biopsy else "Mild contralateral hemiparesis.", "independence": independence, "communication": "Not affected." if is_biopsy else "Moderate impact if dominant hemisphere.", "cognition": "Minimal cognitive impact." if is_biopsy else "Executive and memory deficits projected.", "overallQualityOfLife": qol},
        "surgicalApproach": {
            "recommendedApproach": approach,
            "mapping": {"required": mapping_required, "methods": ["Cortical stimulation mapping","fMRI"] if mapping_required else ["Stereotactic navigation"], "reason": mapping_reason},
            "margins": {"recommended": margins, "eloquentProximity": "Within 10mm" if eloquent else "Safe distance"}
        },
        "risks": risks,
        "recoveryPrognosis": {
            "neuroplasticity": {"potential": "HIGH" if patient_age < 40 else "MODERATE", "factors": [f"Age {patient_age}", "Rehab intensity"], "timeline": "1-3 weeks" if is_biopsy else "3-12 months"},
            "rehabilitation": {"required": not is_biopsy, "types": ["Physical therapy","Cognitive rehabilitation","Speech therapy"], "duration": rehab_duration, "expectedImprovement": rehab_improvement},
            "longTermOutcome": {"bestCase": best_case, "worstCase": worst_case, "mostLikely": most_likely}
        },
        "recommendations": recommendations
    }


generate_fallback_analysis = _fallback
