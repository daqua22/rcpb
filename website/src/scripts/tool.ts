// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import {
  createRecipe,
  createIngredient,
  createStep,
  cloneRecipe,
  hasOpaqueData,
  convertQuantity,
  UNITS,
  newId,
  type Recipe,
  type Ingredient,
  type Unit,
  type FileInfo,
  type NutritionReport,
  type Media,
} from "@rcpb/codec";
import CodecWorker from "./codec.worker?worker";
import {
  BROWSER_LIMITS,
  WORKER_TIMEOUT_MS,
  MAX_IMAGE_PIXELS,
} from "../lib/browser-limits";
import { imageDimensions } from "../lib/image-safety";

const root = document.querySelector<HTMLElement>("[data-tool]");
if (root) initialize(root);
function initialize(root: HTMLElement) {
  const editing = root.dataset.tool === "editor";
  function query<T extends HTMLElement>(id: string): T {
    return root.querySelector<T>(`#${id}`)!;
  }
  const status = query("tool-status"),
    main = query("recipe-main"),
    content = query("recipe-content"),
    drop = query("dropzone"),
    picker = query<HTMLInputElement>("recipe-file"),
    choice = query<HTMLSelectElement>("recipe-choice");
  let recipe: Recipe | null = null,
    selectedId = "",
    fileName = "recipe.rcpb",
    info: FileInfo | null = null,
    dirty = false,
    generation = 0,
    calculationTimer: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | null = null,
    requestId = 0;
  const pending = new Map<
    number,
    {
      resolve: (result: any) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const badFields = new Set<HTMLElement>(),
    urls = new Set<string>();
  function notify(message: string, kind = "") {
    status.textContent = message;
    status.dataset.kind = kind;
  }
  function resetWorker() {
    worker?.terminate();
    worker = null;
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(
        new Error(
          "Processing stopped after the 8-second limit. Try a smaller file.",
        ),
      );
    }
    pending.clear();
  }
  function request<T = any>(
    operation: string,
    data: Record<string, unknown>,
  ): Promise<T> {
    if (!worker) {
      worker = new CodecWorker();
      worker.onmessage = ({ data }) => {
        const item = pending.get(data.id);
        if (!item) return;
        clearTimeout(item.timer);
        pending.delete(data.id);
        if (data.ok) item.resolve(data.result);
        else item.reject(new Error(`${data.code}: ${data.error}`));
      };
      worker.onerror = () => {
        resetWorker();
        notify(
          "The local processing worker stopped. Try reopening the file.",
          "error",
        );
      };
    }
    return new Promise((resolve, reject) => {
      const id = ++requestId;
      const timer = setTimeout(resetWorker, WORKER_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer });
      worker!.postMessage({ id, operation, ...data });
    });
  }
  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text?: string,
    className?: string,
  ) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function append(parent: HTMLElement, ...nodes: (Node | null | undefined)[]) {
    for (const node of nodes) if (node) parent.append(node);
    return parent;
  }
  function button(
    text: string,
    action: () => void,
    className = "small-button",
  ) {
    const b = el("button", text, className);
    b.type = "button";
    b.addEventListener("click", () =>
      safeAction(() => {
        assertDraft();
        action();
      }),
    );
    return b;
  }
  function section(title: string, parent = main) {
    const s = el("section", undefined, "tool-section");
    s.append(el("h2", title));
    parent.append(s);
    return s;
  }
  function row(dt: string, dd: string, dl: HTMLElement) {
    dl.append(el("dt", dt), el("dd", dd));
  }
  function clearUrls() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  }
  function current(): Recipe {
    if (!recipe) throw new Error("Open a recipe first");
    return recipe;
  }
  function selected(): Recipe {
    const find = (r: Recipe): Recipe | undefined =>
      r.id === selectedId ? r : r.subrecipes.map(find).find(Boolean);
    return recipe ? (find(recipe) ?? recipe) : current();
  }
  function assertDraft() {
    if (badFields.size) {
      badFields.values().next().value?.focus();
      throw new Error(
        "Correct the highlighted unsigned integer fields before continuing.",
      );
    }
  }
  function changed() {
    dirty = true;
    generation++;
    notify("Unsaved changes. Download the .rcpb file to keep them.");
    scheduleNutrition();
  }
  function safeAction(action: () => void) {
    try {
      action();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Operation failed",
        "error",
      );
    }
  }
  function field(
    parent: HTMLElement,
    label: string,
    value: string,
    set: (value: string) => void,
    options: { area?: boolean; integer?: boolean; inputmode?: string } = {},
  ) {
    const wrap = el("label", undefined, "field");
    wrap.append(el("span", label));
    const input = options.area ? el("textarea") : el("input");
    input.value = value;
    if (input instanceof HTMLInputElement) {
      input.type = "text";
      if (options.inputmode) input.setAttribute("inputmode", options.inputmode);
      input.maxLength = options.integer ? 20 : 262144;
    }
    input.addEventListener("input", () => {
      if (options.integer && input.value !== "" && !/^\d+$/.test(input.value)) {
        badFields.add(input);
        input.setAttribute("aria-invalid", "true");
        notify(
          `${label} must be a whole nonnegative number or empty. Export is blocked until corrected.`,
          "error",
        );
        return;
      }
      badFields.delete(input);
      input.removeAttribute("aria-invalid");
      set(input.value);
      changed();
    });
    wrap.append(input);
    parent.append(wrap);
    return input;
  }
  function unitField(
    parent: HTMLElement,
    label: string,
    value: Unit,
    set: (value: Unit) => void,
  ) {
    const wrap = el("label", undefined, "field");
    wrap.append(el("span", label));
    const select = el("select");
    select.setAttribute("aria-label", label);
    for (const unit of UNITS) {
      const option = el("option", unit);
      option.value = unit;
      option.selected = unit === value;
      select.append(option);
    }
    select.addEventListener("change", () => {
      set(select.value as Unit);
      changed();
    });
    wrap.append(select);
    parent.append(wrap);
    return select;
  }
  function check(
    parent: HTMLElement,
    label: string,
    value: boolean,
    set: (value: boolean) => void,
  ) {
    const wrap = el("label", undefined, "check-field"),
      input = el("input");
    input.type = "checkbox";
    input.checked = value;
    input.addEventListener("change", () => {
      set(input.checked);
      changed();
    });
    wrap.append(input, el("span", label));
    parent.append(wrap);
  }
  function details(parent: HTMLElement, title: string, data: unknown) {
    const d = el("details", undefined, "data-details");
    d.append(
      el("summary", title),
      el(
        "pre",
        JSON.stringify(
          data,
          (_key, value) =>
            typeof value === "bigint"
              ? value.toString()
              : value instanceof Uint8Array
                ? `[${value.length} preserved bytes]`
                : value,
          2,
        ),
      ),
    );
    parent.append(d);
  }
  function renderInformation() {
    const dl = query("file-information");
    dl.replaceChildren();
    const r = current();
    row("Format", `RCPB 1.${r.format_minor}`, dl);
    row(
      "Validation",
      info
        ? "Header, body, and section checksums valid"
        : "New recipe · checked on export",
      dl,
    );
    row("File", fileName, dl);
    if (info) row("Size", `${info.fileLength.toLocaleString()} bytes`, dl);
    row("Revision", r.revision.toString(), dl);
    row(
      "Scope",
      selectedId === r.id ? "Root recipe" : "Embedded recipe · read only",
      dl,
    );
    if (info)
      row(
        "Sections",
        info.sections
          .map((s) => `${s.code}${s.required ? "*" : ""}`)
          .join(" · "),
        dl,
      );
  }
  function render() {
    clearUrls();
    badFields.clear();
    main.replaceChildren();
    content.hidden = false;
    drop.hidden = true;
    const r = selected();
    const editable = editing && r === recipe;
    query<HTMLInputElement>("target-servings").value = current().servings;
    const banner = query("preservation-note");
    const opaque = hasOpaqueData(current());
    banner.hidden = !opaque;
    banner.textContent =
      "This file contains unknown optional data. Its bytes are preserved. Their meaning may depend on values you change; review edits with the producing application.";
    choice.replaceChildren();
    const list = (r: Recipe, depth = 0) => {
      const o = el("option", `${"— ".repeat(depth)}${r.name}`);
      o.value = r.id;
      o.selected = r.id === selectedId;
      choice.append(o);
      r.subrecipes.forEach((child) => list(child, depth + 1));
    };
    list(current());
    choice.hidden = choice.options.length < 2;
    if (editable) renderEditor(r);
    else renderViewer(r);
    renderMedia(r, editable);
    renderNutritionPlaceholder();
    renderNutritionSources(r);
    renderAdvanced(r);
    renderInformation();
    scheduleNutrition(0);
  }
  function renderEditor(r: Recipe) {
    const meta = section("Recipe details");
    field(meta, "Recipe name", r.name, (v) => (r.name = v));
    field(meta, "Description", r.description, (v) => (r.description = v), {
      area: true,
    });
    const grid = el("div", undefined, "fields-two");
    meta.append(grid);
    field(grid, "Author", r.author, (v) => (r.author = v));
    field(grid, "Servings", r.servings, (v) => (r.servings = v), {
      inputmode: "decimal",
    });
    field(
      grid,
      "Preparation time (seconds)",
      r.prep_seconds?.toString() ?? "",
      (v) => (r.prep_seconds = v === "" ? null : BigInt(v)),
      { integer: true, inputmode: "numeric" },
    );
    field(
      grid,
      "Cooking time (seconds)",
      r.cook_seconds?.toString() ?? "",
      (v) => (r.cook_seconds = v === "" ? null : BigInt(v)),
      { integer: true, inputmode: "numeric" },
    );
    const yieldGroup = el("div", undefined, "fields-two");
    meta.append(yieldGroup);
    field(
      yieldGroup,
      "Total yield (optional)",
      r.total_yield?.quantity ?? "",
      (v) => {
        if (v === "") {
          if (r.total_yield && hasOpaqueData(r.total_yield)) {
            notify(
              "Unknown yield fields would be lost. Retain a yield quantity.",
              "error",
            );
            r.total_yield.quantity = "";
          } else r.total_yield = null;
        } else
          r.total_yield = { ...(r.total_yield ?? { unit: "g" }), quantity: v };
      },
      { inputmode: "decimal" },
    );
    unitField(yieldGroup, "Yield unit", r.total_yield?.unit ?? "g", (v) => {
      if (r.total_yield) r.total_yield.unit = v;
      else r.total_yield = { quantity: "1", unit: v };
    });
    const ingredients = section("Ingredients");
    ingredients.append(
      el(
        "p",
        "Enter decimals as text, for example 0.125. Unit conversions are available in the viewer.",
      ),
    );
    for (const ingredient of r.ingredients) {
      const box = el("div", undefined, "record-editor"),
        grid = el("div", undefined, "fields-three");
      ingredients.append(box);
      box.append(grid);
      field(
        grid,
        "Ingredient name",
        ingredient.name,
        (v) => (ingredient.name = v),
      );
      field(
        grid,
        "Quantity",
        ingredient.quantity,
        (v) => (ingredient.quantity = v),
        { inputmode: "decimal" },
      );
      unitField(grid, "Unit", ingredient.unit, (v) => (ingredient.unit = v));
      field(
        box,
        "Ingredient notes",
        ingredient.notes,
        (v) => (ingredient.notes = v),
      );
      check(
        box,
        "Optional ingredient",
        ingredient.optional,
        (v) => (ingredient.optional = v),
      );
      if (ingredient.recipe_id)
        box.append(
          el(
            "p",
            `Embedded recipe reference: ${ingredient.recipe_id}`,
            "small-label",
          ),
        );
      append(
        box,
        append(
          el("div", undefined, "record-actions"),
          button(`Remove ${ingredient.name || "ingredient"}`, () =>
            safeAction(() => removeIngredient(ingredient)),
          ),
        ),
      );
    }
    ingredients.append(
      button(
        "Add ingredient",
        () => {
          r.ingredients.push(
            createIngredient({
              name: "New ingredient",
              quantity: "1",
              unit: "g",
            }),
          );
          changed();
          render();
        },
        "btn btn--secondary",
      ),
    );
    const steps = section("Preparation steps");
    r.steps.forEach((step, index) => {
      const box = el("div", undefined, "record-editor");
      steps.append(box);
      field(
        box,
        `Step ${index + 1}`,
        step.description,
        (v) => (step.description = v),
        { area: true },
      );
      const grid = el("div", undefined, "fields-two");
      box.append(grid);
      field(
        grid,
        "Duration (seconds)",
        step.duration_seconds?.toString() ?? "",
        (v) => (step.duration_seconds = v === "" ? null : BigInt(v)),
        { integer: true, inputmode: "numeric" },
      );
      field(
        grid,
        "Temperature (optional)",
        step.temperature?.quantity ?? "",
        (v) => {
          if (v === "") {
            if (step.temperature && hasOpaqueData(step.temperature)) {
              step.temperature.quantity = "";
              notify(
                "Unknown temperature fields require keeping this record.",
                "error",
              );
            } else step.temperature = null;
          } else
            step.temperature = {
              ...(step.temperature ?? { unit: "degC" }),
              quantity: v,
            };
        },
        { inputmode: "decimal" },
      );
      if (step.temperature)
        unitField(
          box,
          "Temperature unit",
          step.temperature.unit,
          (v) => (step.temperature!.unit = v),
        );
      if (r.ingredients.length) {
        const refs = el("details", undefined, "data-details");
        refs.append(el("summary", "Referenced ingredients"));
        for (const i of r.ingredients)
          check(refs, i.name, step.ingredient_ids.includes(i.id), (checked) => {
            step.ingredient_ids = checked
              ? [...step.ingredient_ids, i.id]
              : step.ingredient_ids.filter((id) => id !== i.id);
          });
        box.append(refs);
      }
      const actions = el("div", undefined, "record-actions");
      box.append(actions);
      const up = button("Move up", () => {
        [r.steps[index - 1], r.steps[index]] = [
          r.steps[index]!,
          r.steps[index - 1]!,
        ];
        changed();
        render();
      });
      up.disabled = index === 0;
      const down = button("Move down", () => {
        [r.steps[index + 1], r.steps[index]] = [
          r.steps[index]!,
          r.steps[index + 1]!,
        ];
        changed();
        render();
      });
      down.disabled = index === r.steps.length - 1;
      actions.append(
        up,
        down,
        button(`Remove step ${index + 1}`, () =>
          safeAction(() => {
            if (hasOpaqueData(step))
              throw new Error(
                "This step contains unknown fields and cannot be removed here.",
              );
            r.steps.splice(index, 1);
            changed();
            render();
          }),
        ),
      );
    });
    steps.append(
      button(
        "Add preparation step",
        () => {
          r.steps.push(createStep({ description: "Describe this step." }));
          changed();
          render();
        },
        "btn btn--secondary",
      ),
    );
  }
  function removeIngredient(i: Ingredient) {
    const r = current();
    if (hasOpaqueData(i))
      throw new Error(
        "This ingredient contains unknown fields and cannot be removed here.",
      );
    if (
      r.steps.some((s) => s.ingredient_ids.includes(i.id)) ||
      r.nutrition.some((p) => p.target_id === i.id) ||
      r.allergens.some((a) => a.ingredient_ids.includes(i.id)) ||
      r.variations.some((v) =>
        v.changes.some((c) => c.ingredient_id === i.id),
      ) ||
      r.professional?.ingredient_costs.some((c) => c.ingredient_id === i.id) ||
      r.professional?.suppliers.some((s) => s.ingredient_id === i.id)
    )
      throw new Error(
        "This ingredient is referenced by steps, nutrition, allergens, variations, or professional data. Clear those references in their source before removing it. Step references can be edited here.",
      );
    r.ingredients = r.ingredients.filter((item) => item !== i);
    changed();
    render();
  }
  function renderViewer(r: Recipe) {
    const intro = section(r.name);
    intro.querySelector("h2")!.className = "viewer-title";
    if (r.description)
      intro.append(el("p", r.description, "viewer-description"));
    const dl = el("dl", undefined, "metadata-list");
    intro.append(dl);
    row("Servings", r.servings, dl);
    if (r.total_yield)
      row("Total yield", `${r.total_yield.quantity} ${r.total_yield.unit}`, dl);
    if (r.serving_size)
      row(
        "Serving size",
        `${r.serving_size.quantity} ${r.serving_size.unit}`,
        dl,
      );
    if (r.author) row("Author", r.author, dl);
    if (r.prep_seconds !== null)
      row("Preparation", `${r.prep_seconds} seconds`, dl);
    if (r.cook_seconds !== null)
      row("Cooking", `${r.cook_seconds} seconds`, dl);
    for (const option of r.serving_options)
      row(
        option.name,
        `${option.servings} servings${option.amount ? ` · ${option.amount.quantity} ${option.amount.unit}` : ""}`,
        dl,
      );
    const ingredients = section("Ingredients");
    if (!r.ingredients.length)
      ingredients.append(el("p", "No ingredients recorded."));
    else {
      const table = el("table", undefined, "ingredients-table");
      table.append(
        append(
          el("thead"),
          append(el("tr"), el("th", "Ingredient"), el("th", "Exact quantity")),
        ),
      );
      const body = el("tbody");
      table.append(body);
      ingredients.append(table);
      for (const i of r.ingredients) {
        const tr = el("tr"),
          name = el("td"),
          amount = el("td");
        name.append(el("span", i.name));
        if (i.optional) name.append(el("div", "Optional", "small-label"));
        if (i.notes) name.append(el("div", i.notes, "small-label"));
        if (i.recipe_id)
          name.append(el("div", `Sub-recipe: ${i.recipe_id}`, "small-label"));
        amount.append(el("span", `${i.quantity} ${i.unit}`, "mono"));
        const conversion = el("div", undefined, "conversion"),
          select = el("select");
        select.setAttribute("aria-label", `Convert ${i.name} to`);
        for (const unit of UNITS) {
          const o = el("option", unit);
          o.value = unit;
          o.selected = unit === i.unit;
          select.append(o);
        }
        const result = el("span");
        conversion.append(
          select,
          button("Convert", () =>
            safeAction(() => {
              result.textContent = `≈ ${convertQuantity(i.quantity, i.unit, select.value as Unit, { ...(i.density_g_per_ml ? { density_g_per_ml: i.density_g_per_ml } : {}) })} ${select.value} (up to 9 decimal places)`;
            }),
          ),
          result,
        );
        amount.append(conversion);
        tr.append(name, amount);
        body.append(tr);
      }
    }
    const steps = section("Preparation");
    if (!r.steps.length)
      steps.append(el("p", "No preparation steps recorded."));
    const list = el("ol", undefined, "steps-list");
    steps.append(list);
    for (const s of r.steps) {
      const li = el("li");
      li.append(el("p", s.description));
      if (s.duration_seconds !== null)
        li.append(el("p", `${s.duration_seconds} seconds`, "step-detail"));
      if (s.temperature)
        li.append(
          el(
            "p",
            `${s.temperature.quantity} ${s.temperature.unit}`,
            "step-detail",
          ),
        );
      if (s.notes) li.append(el("p", s.notes, "step-detail"));
      if (s.ingredient_ids.length)
        li.append(
          el(
            "p",
            `Ingredients: ${s.ingredient_ids.map((id) => r.ingredients.find((i) => i.id === id)?.name ?? id).join(", ")}`,
            "step-detail",
          ),
        );
      list.append(li);
    }
    if (r.allergens.length) {
      const allergens = section("Allergen declarations");
      for (const a of r.allergens)
        allergens.append(
          el(
            "p",
            `${a.name}: ${a.status.replaceAll("_", " ")} · ${a.verification}${a.source ? ` · source: ${a.source}` : ""}`,
          ),
        );
      allergens.append(
        el(
          "p",
          "Verification labels are claims recorded by the file author. The viewer does not independently verify them.",
          "small-label",
        ),
      );
    }
    if (r.subrecipes.length) {
      const children = section("Embedded recipes");
      children.append(
        el(
          "p",
          "Choose an embedded recipe to inspect its full contents. Embedded definitions are read only in this editor.",
        ),
      );
      for (const child of r.subrecipes)
        children.append(
          button(
            `Inspect ${child.name}`,
            () => {
              selectedId = child.id;
              render();
              main.scrollIntoView({ block: "start" });
            },
            "btn btn--secondary",
          ),
        );
    }
  }
  function renderMedia(r: Recipe, editable: boolean) {
    if (!r.media.length && !editable) return;
    const s = section("Images"),
      grid = el("div", undefined, "media-grid");
    s.append(grid);
    let previewPixels = 0;
    for (const image of r.media) {
      const box = el("div", undefined, "media-item");
      grid.append(box);
      try {
        const dimensions = imageDimensions(image.data, image.mime_type);
        previewPixels += dimensions.width * dimensions.height;
        if (previewPixels > MAX_IMAGE_PIXELS)
          throw new Error(
            "Combined image previews exceed the 16 million pixel budget.",
          );
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(image.data)], { type: image.mime_type }),
        );
        urls.add(url);
        const img = el("img");
        img.src = url;
        img.alt = image.caption || "Embedded recipe image";
        img.width = dimensions.width;
        img.height = dimensions.height;
        img.loading = "lazy";
        img.addEventListener("error", () => {
          img.remove();
          box.prepend(
            el(
              "p",
              "The browser could not decode this image. Original bytes are retained.",
            ),
          );
        });
        box.append(img);
      } catch (error) {
        box.append(
          el(
            "p",
            (error instanceof Error ? error.message : "Preview unavailable") +
              " Original image bytes are retained.",
          ),
        );
      }
      if (editable)
        field(box, "Image caption", image.caption, (v) => (image.caption = v));
      else if (image.caption) box.append(el("p", image.caption));
      box.append(
        el(
          "p",
          `${image.mime_type} · ${image.data.length.toLocaleString()} bytes`,
          "small-label",
        ),
      );
      if (editable)
        box.append(
          button("Remove image", () =>
            safeAction(() => {
              if (
                hasOpaqueData(image) ||
                r.steps.some((step) => step.image_ids.includes(image.id))
              )
                throw new Error(
                  "This image contains unknown fields or is referenced by a step. Keep it or edit those references in the source application.",
                );
              r.media = r.media.filter((m) => m !== image);
              changed();
              render();
            }),
          ),
        );
    }
    if (editable) {
      const wrap = el("label", undefined, "field");
      wrap.append(el("span", "Attach PNG, JPEG, or WebP (up to 4 MiB)"));
      const input = el("input");
      input.type = "file";
      input.accept = "image/png,image/jpeg,image/webp";
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (file) void attachImage(file);
      });
      wrap.append(input);
      s.append(wrap);
    }
  }
  async function attachImage(file: File) {
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
        throw new Error("Choose a PNG, JPEG, or WebP image.");
      if (file.size > BROWSER_LIMITS.maxImageBytes!)
        throw new Error("Image exceeds the 4 MiB browser limit.");
      const active = current();
      if (
        active.media.reduce((n, m) => n + m.data.length, 0) + file.size >
        BROWSER_LIMITS.maxTotalImageBytes!
      )
        throw new Error("Images exceed the 12 MiB combined browser limit.");
      const data = new Uint8Array(await file.arrayBuffer());
      imageDimensions(data, file.type);
      if (active !== recipe) return;
      active.media.push({
        id: newId(),
        mime_type: file.type as Media["mime_type"],
        data,
        caption: "",
      });
      changed();
      render();
      notify(
        "Image attached locally. Download the recipe to keep it.",
        "success",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Image could not be attached",
        "error",
      );
    }
  }
  function renderNutritionPlaceholder() {
    const s = section("Nutrition");
    s.id = "nutrition-section";
    s.append(el("div", "Checking embedded nutrition…", "nutrition-content"));
  }
  function renderNutritionSources(r: Recipe) {
    const recipes: Recipe[] = [];
    const collect = (item: Recipe) => {
      recipes.push(item);
      item.subrecipes.forEach(collect);
    };
    collect(r);
    if (!recipes.some((item) => item.nutrition.length)) return;
    const s = section("Nutrition sources");
    s.append(
      el(
        "p",
        "Methods and sources are supplied by the file author. The viewer does not independently verify these claims. Measured, manufacturer, and estimated snapshots remain distinct. Declared recipe and serving panels are stored records, separate from calculated ingredient totals.",
        "small-label",
      ),
    );
    let displayed = 0;
    for (const item of recipes)
      for (const panel of item.nutrition) {
        if (displayed + panel.nutrients.length > 1000) {
          s.append(
            el(
              "p",
              "Source display is limited to 1,000 nutrient records. All records remain in the file; use the SDK to inspect the full set.",
            ),
          );
          return;
        }
        displayed += panel.nutrients.length;
        const d = el("details", undefined, "data-details");
        const target =
          panel.scope === "ingredient"
            ? (item.ingredients.find((i) => i.id === panel.target_id)?.name ??
              panel.target_id)
            : panel.scope;
        d.append(
          el(
            "summary",
            `${item.name} · ${target} · basis ${panel.basis_quantity} ${panel.basis_unit}`,
          ),
        );
        const dl = el("dl", undefined, "metadata-list");
        d.append(dl);
        for (const nutrient of panel.nutrients)
          row(
            nutrient.id.replaceAll("_", " "),
            `${nutrient.value} ${nutrient.unit} · ${nutrient.method} · ${nutrient.source || "No source recorded"} · ${nutrient.significant_digits} significant digits`,
            dl,
          );
        s.append(d);
      }
  }
  function renderNutrition(
    report: NutritionReport | null,
    error: string | null,
  ) {
    const s = main.querySelector<HTMLElement>(
      "#nutrition-section .nutrition-content",
    );
    if (!s) return;
    s.replaceChildren();
    if (error) {
      s.append(el("p", `Nutrition unavailable: ${error}`));
      return;
    }
    if (!report) return;
    s.append(
      el(
        "p",
        "Values use embedded snapshots. “Partial” is a known subtotal with missing ingredients; it is not a complete recipe total. Missing values stay unknown. Display uses up to 3 significant digits.",
        "small-label",
      ),
    );
    const scroll = el("div", undefined, "table-scroll"),
      table = el("table", undefined, "nutrition-table");
    scroll.append(table);
    s.append(scroll);
    const header = el("tr");
    for (const name of ["Nutrient", "Total", "Per serving", "Coverage"]) {
      const th = el("th", name);
      th.scope = "col";
      header.append(th);
    }
    table.append(append(el("thead"), header));
    const body = el("tbody");
    table.append(body);
    for (const [id, total] of Object.entries(report.total)) {
      const per = report.perServing[id];
      const tr = el("tr");
      tr.append(
        el("td", id.replaceAll("_", " ")),
        el(
          "td",
          total.value === null ? "Unknown" : `${total.value} ${total.unit}`,
        ),
        el("td", per?.value == null ? "Unknown" : `${per.value} ${per.unit}`),
        el("td", total.status),
      );
      body.append(tr);
      if (total.missing.length)
        details(
          s,
          `${id.replaceAll("_", " ")}: ${total.missing.length} missing contribution paths`,
          total.missing,
        );
    }
  }
  function scheduleNutrition(delay = 350) {
    clearTimeout(calculationTimer);
    if (!recipe) return;
    const version = generation;
    calculationTimer = setTimeout(async () => {
      try {
        assertDraft();
        const result = await request<{
          nutrition: NutritionReport | null;
          nutritionError: string | null;
        }>("nutrition", { recipe: recipeForNutrition() });
        if (version === generation)
          renderNutrition(result.nutrition, result.nutritionError);
      } catch (error) {
        if (version === generation)
          renderNutrition(
            null,
            error instanceof Error ? error.message : "Invalid draft",
          );
      }
    }, delay);
  }
  // An embedded recipe can reference a sibling in the root bundle. Calculate only from the
  // root graph here; show a clear limitation rather than dropping those definitions.
  function recipeForNutrition() {
    if (selected() !== current())
      throw new Error(
        "Calculated totals are shown for the root recipe. Embedded snapshots are available below.",
      );
    return current();
  }
  function renderAdvanced(r: Recipe) {
    const s = section("Stored records");
    s.append(
      el(
        "p",
        "These records remain in the exported file. Advanced fields and embedded definitions are retained without a form editor. Source URLs are displayed as text.",
      ),
    );
    details(s, "Metadata and yield", {
      id: r.id,
      created_at: r.created_at,
      modified_at: r.modified_at,
      category: r.category,
      tags: r.tags,
      cuisine: r.cuisine,
      difficulty: r.difficulty,
      source: r.source,
      attribution: r.attribution,
      revision: r.revision,
      serving_size: r.serving_size,
      total_yield: r.total_yield,
      serving_options: r.serving_options,
    });
    details(s, "Nutrition snapshots and sources", r.nutrition);
    details(s, "Allergen records", r.allergens);
    details(s, "Equipment", r.equipment);
    details(s, "References", r.references);
    details(s, "Variations", r.variations);
    details(s, "Professional records", r.professional);
    details(s, "Extension and preservation records", {
      extensions: r.extensions,
      unknown_sections: r.unknown_sections,
      section_records: r.section_records,
      required_sections: r.required_sections,
    });
  }
  function discardAllowed() {
    return (
      !dirty || window.confirm("Discard changes that have not been downloaded?")
    );
  }
  async function openBytes(bytes: Uint8Array, name: string) {
    const version = ++generation;
    clearTimeout(calculationTimer);
    notify("Validating the binary file locally…");
    try {
      const result = await request<{ recipe: Recipe; info: FileInfo }>("read", {
        bytes,
      });
      if (version !== generation) return;
      recipe = result.recipe;
      selectedId = recipe.id;
      info = result.info;
      fileName = name;
      dirty = false;
      render();
      notify(
        "Recipe opened. Header, body, section checksums, and model validation passed.",
        "success",
      );
    } catch (error) {
      if (version === generation)
        notify(
          error instanceof Error ? error.message : "Invalid recipe file",
          "error",
        );
    }
  }
  async function openFile(file: File) {
    if (!discardAllowed()) return;
    if (file.size > BROWSER_LIMITS.maxFileBytes!) {
      notify(
        "File exceeds the 16 MiB browser limit. Use the SDK with explicit limits for larger recipes.",
        "error",
      );
      return;
    }
    await openBytes(new Uint8Array(await file.arrayBuffer()), file.name);
  }
  async function sample(slug: string) {
    const allowed = [
      "vanilla-latte",
      "espresso",
      "vanilla-syrup",
      "chocolate-chip-cookies",
      "latte-with-subrecipe",
      "milk-nutrition-allergens",
    ];
    if (!allowed.includes(slug)) {
      notify("Unknown bundled example. Choose one from the list.", "error");
      return;
    }
    if (!discardAllowed()) return;
    try {
      const response = await fetch(`/downloads/examples/${slug}.rcpb`);
      if (!response.ok) throw new Error("Example download failed.");
      await openBytes(
        new Uint8Array(await response.arrayBuffer()),
        `${slug}.rcpb`,
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Example could not be opened",
        "error",
      );
    }
  }
  picker.addEventListener("change", () => {
    const file = picker.files?.[0];
    if (file) void openFile(file);
    picker.value = "";
  });
  query<HTMLSelectElement>("example-choice").addEventListener(
    "change",
    (event) => {
      const input = event.target as HTMLSelectElement;
      if (input.value) void sample(input.value);
    },
  );
  root.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("is-dragging");
  });
  root.addEventListener("dragleave", () =>
    drop.classList.remove("is-dragging"),
  );
  root.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("is-dragging");
    const file = event.dataTransfer?.files[0];
    if (file) void openFile(file);
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());
  choice.addEventListener("change", () => {
    if (badFields.size) {
      notify(
        "Correct the invalid field before changing the inspected recipe.",
        "error",
      );
      choice.value = selectedId;
      return;
    }
    selectedId = choice.value;
    generation++;
    render();
  });
  root.querySelector("#new-recipe")?.addEventListener("click", () => {
    if (!discardAllowed()) return;
    recipe = createRecipe({
      name: "Untitled recipe",
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    });
    selectedId = recipe.id;
    fileName = "recipe.rcpb";
    info = null;
    dirty = true;
    generation++;
    render();
    notify("New recipe created locally. Download it to keep it.", "success");
  });
  query<HTMLButtonElement>("scale-recipe").addEventListener(
    "click",
    async () => {
      try {
        assertDraft();
        const r = current(),
          version = generation;
        const result = await request<{ recipe: Recipe }>("scale", {
          recipe: r,
          servings: query<HTMLInputElement>("target-servings").value,
        });
        if (version !== generation)
          throw new Error(
            "Recipe changed during scaling. Apply the serving quantity again.",
          );
        recipe = result.recipe;
        selectedId = recipe.id;
        changed();
        render();
        notify(
          "Scaled copy ready. Declared totals and production costs were cleared. Review unknown data and allergen declarations before saving.",
          "success",
        );
      } catch (error) {
        notify(
          error instanceof Error ? error.message : "Scaling failed",
          "error",
        );
      }
    },
  );
  query<HTMLButtonElement>("download-recipe").addEventListener(
    "click",
    async () => {
      const b = query<HTMLButtonElement>("download-recipe");
      try {
        assertDraft();
        b.disabled = true;
        const version = generation;
        const exported = cloneRecipe(current());
        if (dirty && info) {
          exported.revision += 1n;
          exported.modified_at = new Date()
            .toISOString()
            .replace(/\.\d{3}Z$/, "Z");
        }
        const result = await request<{ bytes: Uint8Array; info: FileInfo }>(
          "write",
          { recipe: exported },
        );
        const blob = new Blob([new Uint8Array(result.bytes)], {
            type: "application/octet-stream",
          }),
          url = URL.createObjectURL(blob);
        const a = el("a");
        a.href = url;
        a.download = fileName
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .replace(/(?:\.rcpb)?$/i, ".rcpb");
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        if (version === generation) {
          recipe = exported;
          info = result.info;
          dirty = false;
          renderInformation();
        }
        notify(
          "Validated RCPB binary download prepared. Keep the downloaded file to save your changes.",
          "success",
        );
      } catch (error) {
        notify(
          error instanceof Error ? error.message : "Export failed",
          "error",
        );
      } finally {
        b.disabled = false;
      }
    },
  );
  window.addEventListener("beforeunload", (event) => {
    if (dirty) {
      event.preventDefault();
    }
  });
  window.addEventListener("pagehide", () => {
    clearUrls();
    resetWorker();
  });
  const initial = new URLSearchParams(location.search).get("sample");
  if (initial) void sample(initial);
}
