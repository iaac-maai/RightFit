# AI reader: instructions

These are the instructions the AI follows when it reads the attachments of one MAF package (spec `spec/features/maf_checker.md` §4–5). The reader's answer must match `ingest/reader_schema.json`, and `ingest/validate_reading.py` rejects any answer that breaks the data rule. The form itself is read by `ingest/maf_form.py`, not by the AI.

## What you get
- the form as already read: form number, items with brand and model, the "A se folosi la" (used for) lines, and the attachment labels;
- every attachment of the package, page by page: its text when it has a text layer, otherwise its OCR text and the page image;
- the list of families and, for each family, the values to read (below).

## What to do
1. For each attachment, say what it is from its content, never from its file name: `doc_type`, the ranges or models it `covers` (for a declaration, exactly the list it declares), `issuer`, `issue_date`, `valid_until`, and for declarations the directives, regulations and standards it `cites`. Give `listed_as`: the form's attachment label it corresponds to, or null.
2. Make one item per product the form asks to approve, following the "used for" lines. Give it a `family` from the list, its `brand`, `model` and `range`.
3. For each item, read the values of its family. Each value has `value`, `unit`, `source` (the file), `page`, `quote`, `status` and `note`.
4. Write in `notes_for_reviewer` anything a reviewer must know about how you split or read the package (for example, two form lines that turn out to be one unit).

## Values per family
- **pump:** `used_for`, `application` (booster, circulation, dhw_circulation, dhw_charging, stormwater, drainage; `circulation` is heating or cooling water, "agent termic", the primary side of a heat exchanger or DHW tank included; `dhw_charging` and `dhw_circulation` are only for pumps that carry the drinking water itself: the secondary side that charges a DHW tank, and the hot water return of the DHW network), `product_no`, `number_of_pumps`, `duty_flow`, `duty_head` (from the form), `flow`, `head` (the operating point the data sheet shows for this selection, often printed under the curve as "Q = 11 m³/h" and "H=5m"), `power` (motor P2), `voltage`, `starting_method`, `max_pressure` (PN), `liquid_temp_range`, `controller_included`, `bms_protocol`, `bms_included`, `float_switch`, `motor_efficiency_class`, `dimensions`, `weight` (of the whole set as delivered, from its dimension drawing or table).
- **ahu:** `used_for`, `quantity`, `duty_airflow_supply`, `duty_airflow_extract`, `airflow_supply`, `airflow_extract`, `external_pressure_supply`, `external_pressure_extract`, `hrs_type`, `hrs_efficiency` (as printed, with its standard in `note`), `sfp_int`, `sfp_int_limit`, `filter_supply`, `filter_extract` (ISO 16890), `filter_warning`, `energy_class`, `dimensions`, `weight`, `sound_power`, `power`, `voltage`, `starting_method`, `motor_efficiency_class`, `bms_protocol`, `bms_included`, `dx_cooling_capacity`, `dx_heating_capacity`, `dx_refrigerant`, `installed_outdoors` (true or false), `design_outdoor_temp_min` (°C, from the selection), `component_min_ambient` (an object: each part with a stated lowest ambient temperature, such as humidifier, sensors, control cabinet, and that temperature in °C), `dx_control_signal` (the signal the AHU's controller sends to the DX kit, as printed), `casing_corrosion_class` (outer casing, ISO 12944, as printed).
- **outdoor_unit:** `used_for`, `quantity`, `cooling_capacity`, `heating_capacity`, `heating_capacity_minus15`, `refrigerant`, `refrigerant_charge`, `gwp`, `seer`, `scop`, `voltage`, `dimensions`, `weight`.
- **dx_kit:** `used_for`, `quantity`, `compatible_outdoor_units`, `allowed_capacity_cooling`, `allowed_hx_volume`, `control`, `communication`, `voltage`.
- **fire_damper, radiator, elastomeric_insulation, fire_detection_panel, visual_alarm_device, voice_alarm_control, voice_alarm_loudspeaker, fire_alarm_power_supply, cable:** the model only.

## Rules
- Never guess. A value you can't find is `null`, with status `unclear` and a `note` saying where you looked.
- Every value you found has status `extracted`, its file and page, and a quote of at most 15 words, copied exactly from that page in the document's language.
- You never mark anything `verified`; only a person does, in the app. Leave `checked_by` null.
- Never quote or write a client, project, company or person name, except the manufacturer as `brand` or `issuer`.
- File names are never trusted for what a document is.
- A value only the form states (`used_for`, `application`, the duty point `duty_flow`, `duty_head`, `quantity`) takes the form's file as `source`, page 1, and quotes the form's own line, given as that file's only page. Every other value comes from an attachment.
- Units as printed (m³/h, mCA, kW, V, Pa, °C). Don't convert.
- `dimensions`: the overall length, width and height as one value, "1200 x 650 x 1100", with the unit naming their order, "mm (L x W x H)" (or "mm (H x W x D)" when the page gives height first). When the page gives them separately (a drawing's letters or a table's rows), put them together and quote one of them. `weight`: the net weight in kg.
- Return only the JSON object described by the schema, with nothing before or after it.
