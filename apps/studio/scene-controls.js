export function sceneControls(container, readProject, updateProject, status) {
  const names = { obstacle: "Obstacle", shade: "Shade", neighbor: "Neighbor plant" };
  const addButtons = ["obstacle", "shade", "neighbor"].map(kind => ({
    kind, button: document.getElementById("add-" + kind)
  }));

  function render() {
    const { volumes } = readProject();
    container.replaceChildren(...volumes.map((volume, index) => {
      const box = document.createElement("fieldset");
      box.className = "scene-volume";
      const title = document.createElement("legend");
      title.textContent = names[volume.kind] + " " + (index + 1);
      box.append(title);

      function change(patch, input, previous) {
        const next = readProject().volumes.map((item, i) => i === index ? { ...item, ...patch } : item);
        try {
          updateProject(next);
        } catch (error) {
          input.value = previous;
          status(error.message);
        }
      }

      for (const bound of ["min", "max"]) {
        const row = document.createElement("div");
        row.className = "volume-bounds";
        for (const [axis, name] of ["X", "Y", "Z"].entries()) {
          const label = document.createElement("label");
          label.textContent = name + " " + bound;
          const input = document.createElement("input");
          input.type = "number";
          input.step = "0.1";
          input.value = volume[bound][axis];
          input.onchange = () => {
            const previous = readProject().volumes[index][bound];
            const values = [...previous];
            values[axis] = input.valueAsNumber;
            change({ [bound]: values }, input, previous[axis]);
          };
          label.append(input);
          row.append(label);
        }
        box.append(row);
      }
      if (volume.kind !== "obstacle") {
        const label = document.createElement("label");
        label.className = "field";
        label.textContent = volume.kind === "neighbor" ? "Crown density" : "Strength";
        const input = document.createElement("input");
        input.type = "number";
        input.min = 0;
        input.max = 1;
        input.step = 0.05;
        input.value = volume.strength;
        input.onchange = () =>
          change({ strength: input.valueAsNumber }, input, readProject().volumes[index].strength);
        label.append(input);
        box.append(label);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove " + names[volume.kind].toLowerCase();
      remove.onclick = () => {
        updateProject(readProject().volumes.filter((_, i) => i !== index));
        render();
        addButtons.find(entry => entry.kind === volume.kind).button.focus();
      };
      box.append(remove);
      return box;
    }));
    for (const { button } of addButtons) button.disabled = volumes.length >= 32;
  }

  for (const { kind, button } of addButtons) {
    button.onclick = () => {
      const { volumes, height } = readProject();
      const x = 0.8 + volumes.length * 0.3;
      updateProject([...volumes, { kind, min: [x, 0, -1.5], max: [x + 0.7, height, 1.5] }]);
      render();
      container.lastElementChild.querySelector("input").focus();
    };
  }
  return render;
}
