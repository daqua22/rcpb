# RCPB v1 registry

SPDX-License-Identifier: CC-BY-4.0

Format major/minor: 1.0. All defined section schemas: 1.

| FourCC | Meaning | Required in every file |
|---|---|---|
| META | Metadata | yes |
| INGR | Ingredient list | yes |
| STEP | Ordered step list | yes |
| YILD | Yield and serving options | yes |
| NUTR | Nutrition panels | no |
| ALLR | Allergen declarations | no |
| MEDI | Embedded images | no |
| EQPT | Equipment and settings | no |
| REFS | Recipe/source references | no |
| VARI | Proposed variations | no |
| SUBR | Complete embedded recipe files | no |
| PROF | Professional kitchen data | no |
| EXTN | Namespaced opaque extension metadata | no |

Field IDs, nutrient IDs, kinds and the closed unit registry are enumerated in
SPEC.md. X-prefixed FourCCs are private experiments, not registered public
semantics. Other FourCCs and reserved fields are reserved for future registration.
The media type `application/vnd.rcpb` is proposed, not IANA-registered.

Propose a registration with: owner/contact, public specification and license,
exact bytes, section version, required/optional behavior, limits, example vectors,
compatibility rationale, and tests. The lead maintainer reviews public assignments.
Do not reuse an existing code with new semantics. Namespace ownership in EXTN
must be honest; the fixtures use the reserved `https://example.org/rcpb/example`
namespace as an example, without claiming domain ownership or registration.
