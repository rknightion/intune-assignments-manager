---
title: CSV Import & Export
description: Export assignment records and prepare a consistent selection for Bulk Assign
kind: reference
reader: user
tags:
  - csv
  - import
  - export
  - assignments
---

# CSV Import & Export

Export assignments from an item's detail page to inspect them in a spreadsheet. Each row describes one item and one target. An export is a record, not a rollback file. Bulk Assign merges changes with existing assignments.

## Prepare a file

Bulk Assign uses one configuration for every selected item. Give each item the **same set of targets and exclusions**. Use **one intent, filter and filter mode** on every row. Split different configurations into separate files, including filtered and unfiltered rows. Row order does not matter.

```csv
ItemType,ItemName,ItemId,TargetType,GroupName,GroupId,Intent,FilterName,FilterId,FilterMode
app,Example,item-1,allDevices,,,required,,,
app,Example,item-1,group,Example group,group-1,required,,,
```

Replace the example IDs with IDs from the destination tenant. Keep the `ItemType`, `ItemName` and `TargetType` headers even if you use IDs throughout.

- `ItemType`: `app`, `profile`, `compliance`, `security`, `updateRing`, `remediation` or `script`. A legacy `profile` must resolve to a configuration policy. For older ring exports, change the type to `updateRing` or export again. `featureUpdate`, `qualityUpdate` and `driverUpdate` identify exports that Bulk Assign cannot apply.
- `ItemId`: required except for apps and configuration profiles, which can use an exact name instead.
- `TargetType`: `group`, `exclusion`, `allDevices` or `allUsers`, in any letter case. For a group or exclusion, supply `GroupId` or `GroupName`.
- `Intent`: `required` (default), `available`, `uninstall` or `availableWithoutEnrollment`. Non-app exports can use `applicable` because they do not set an app intent.
- `FilterId` or `FilterName`: supply one with `FilterMode` set to `include` or `exclude`, or leave all three blank.

Names are labels when an ID is present. Name searches ignore case. Prefer IDs, particularly where names are duplicated. When moving between tenants, replace item, group and filter IDs.

### Names that look like formulas

Spreadsheets treat a cell that starts with `=`, `+`, `-`, `@`, a tab or a line break as a formula. Exports put an apostrophe in front of such text, so it opens as text. Plain numbers are left as they are. Import checks both the written name and the name without that apostrophe. If both exist, supply an ID. Excel can drop the protection if you save the file and open it again.

## Import

Open **Bulk Assign**, choose **Import CSV** and select your file. Correct any errors before importing. The wizard refuses the whole file if a row is invalid or the configurations differ. It does not select a subset or choose the most common intent.

Confirm the preview to load the items. If a lookup fails, the wizard keeps your previous selection. Otherwise, check the changes and resolve conflicts in **Review** before applying.
