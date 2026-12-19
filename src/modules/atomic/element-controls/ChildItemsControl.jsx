/* eslint-env browser */
/* eslint-disable react/prop-types */

/**
 * ChildItemsControl — a GENERIC "items" element-control: one row per direct
 * child of a given element type, with add / duplicate / remove / drag-reorder /
 * rename. Same shape as StackCardsControl (a custom list, never Elementor's
 * <Repeater>, rows are a LIVE PROJECTION of the real child elements), but the
 * child type and wording come from the PHP side as props, so a new nested
 * widget needs only a PHP stub — no new JSX per widget.
 *
 * First user: Pro's Morph Slider (three.js) — Aaeaddon_A_Morph_Slides_Control
 * passes { itemType: 'e-aae-a-morph-slide', itemLabel: 'Slide', … }.
 *
 * Props (from Element_Control_Base::get_props()):
 *   itemType   string  child elType to list (required)
 *   itemLabel  string  singular noun, e.g. "Slide"
 *   minItems   number  rows below this show minNotice; remove stops at 1
 *   minNotice  string  hint shown while there are fewer than minItems
 *
 * "+" DUPLICATES THE LAST ITEM rather than inserting an empty one: a slide
 * without its image and heading/text/button is useless, and the duplicate
 * lands right after the last item — i.e. before any non-item siblings
 * (arrows, counter) the parent holds. With no item left it falls back to a
 * fresh element whose default children Elementor seeds client-side.
 *
 * Clicking a row expands its rename field and scrolls that child into view on
 * the canvas, without changing the editor's selection.
 */

import * as React from 'react';
import {
	createElements,
	duplicateElements,
	getContainer,
	moveElements,
	removeElements,
	updateElementEditorSettings,
	useElementEditorSettings,
} from '@elementor/editor-elements';
import {
	__privateUseListenTo as useListenTo,
	commandEndEvent,
	v1ReadyEvent,
} from '@elementor/editor-v1-adapters';
import { useElement } from '@elementor/editor-editing-panel';
import {
	Box,
	Collapse,
	IconButton,
	Stack,
	TextField,
	Tooltip,
	Typography,
} from '@elementor/ui';

/** Live projection of the parent's direct children of `itemType`. */
function useChildItems( parentId, itemType ) {
	const cacheRef = React.useRef( { signature: null, value: [] } );

	return useListenTo(
		[
			v1ReadyEvent(),
			commandEndEvent( 'document/elements/create' ),
			commandEndEvent( 'document/elements/delete' ),
			commandEndEvent( 'document/elements/update' ),
			commandEndEvent( 'document/elements/settings' ),
			commandEndEvent( 'document/elements/set-settings' ),
			commandEndEvent( 'document/elements/duplicate' ),
			commandEndEvent( 'document/elements/move' ),
		],
		() => {
			const children = getContainer( parentId )?.model?.get?.( 'elements' );

			if ( ! children || ! itemType ) {
				if ( cacheRef.current.signature !== '' ) {
					cacheRef.current = { signature: '', value: [] };
				}
				return cacheRef.current.value;
			}

			const next = [];
			const signatureParts = [];
			let position = 0;
			children.each( ( model ) => {
				const at = position++;
				if ( ( model.get( 'widgetType' ) || model.get( 'elType' ) ) !== itemType ) {
					return;
				}
				const id = model.get( 'id' );
				const editorSettings = model.get( 'editor_settings' ) || {};
				// `at` = index among ALL children, which is what moveElements
				// needs when items share the parent with other elements.
				next.push( { id, editorSettings, at } );
				signatureParts.push( `${ id }:${ at }:${ editorSettings.title || '' }` );
			} );

			const signature = signatureParts.join( '|' );
			if ( cacheRef.current.signature !== signature ) {
				cacheRef.current = { signature, value: next };
			}
			return cacheRef.current.value;
		},
		[ parentId, itemType ]
	);
}

function scrollIntoCanvas( elementId ) {
	try {
		const el = getContainer( elementId )?.view?.el;
		if ( el && el.scrollIntoView ) {
			el.scrollIntoView( { behavior: 'smooth', block: 'center' } );
		}
	} catch ( e ) {}
}

export function ChildItemsControl( { label, itemType, itemLabel = 'Item', minItems = 1, minNotice = '' } ) {
	const { element } = useElement();
	const parentId = element.id;
	const noun = itemLabel || 'Item';

	const items = useChildItems( parentId, itemType );

	const rows = ( items || [] ).map( ( item, index ) => ( {
		id: item.id,
		at: item.at,
		title: item.editorSettings?.title || `${ noun } ${ index + 1 }`,
		index,
	} ) );

	const [ expandedId, setExpandedId ] = React.useState( null );
	const [ dragFrom, setDragFrom ] = React.useState( null );
	const [ dragOver, setDragOver ] = React.useState( null );

	const handleRowClick = ( row ) => {
		setExpandedId( ( cur ) => ( cur === row.id ? null : row.id ) );
		scrollIntoCanvas( row.id );
	};

	const handleAdd = () => {
		const last = rows[ rows.length - 1 ];
		if ( last ) {
			duplicateElements( {
				elementIds: [ last.id ],
				title: noun,
				subtitle: `${ noun } added`,
			} );
			return;
		}
		const parent = getContainer( parentId );
		if ( ! parent ) {
			return;
		}
		createElements( {
			title: noun,
			subtitle: `${ noun } added`,
			elements: [
				{
					container: parent,
					// `elements: []` must be present — Elementor's delete runs
					// deselectRecursive() and throws on an undefined collection.
					model: {
						elType: itemType,
						editor_settings: { title: `${ noun } 1` },
						elements: [],
						hydrateDefaultChildren: true,
					},
					options: { at: 0 },
				},
			],
		} );
	};

	const handleDuplicate = ( row ) => {
		duplicateElements( {
			elementIds: [ row.id ],
			title: noun,
			subtitle: `${ noun } duplicated`,
		} );
	};

	const handleRemove = ( row ) => {
		removeElements( {
			elementIds: [ row.id ],
			title: noun,
			subtitle: `${ noun } removed`,
		} );
		if ( expandedId === row.id ) {
			setExpandedId( null );
		}
	};

	const handleDrop = ( toIndex ) => {
		const from = dragFrom;
		setDragFrom( null );
		setDragOver( null );
		if ( from == null || from === toIndex ) {
			return;
		}
		// Re-fetch: containers detach after any mutation.
		const parent = getContainer( parentId );
		const movedId = rows[ from ]?.id;
		const target = rows[ toIndex ];
		const movedElement = movedId ? getContainer( movedId ) : null;
		if ( parent && target && movedElement && movedElement.parent?.id === parent.id ) {
			moveElements( {
				title: noun,
				subtitle: `${ noun } reordered`,
				moves: [
					{
						element: movedElement,
						targetContainer: parent,
						options: { at: target.at },
					},
				],
			} );
		}
	};

	return (
		<Stack gap={ 1 }>
			<Stack direction="row" alignItems="center" justifyContent="space-between">
				<Typography variant="caption" sx={ { fontWeight: 500, color: 'text.secondary' } }>
					{ label }
				</Typography>
				<Tooltip title={ `Add ${ noun }` }>
					<IconButton size="tiny" onClick={ handleAdd } aria-label={ `Add ${ noun }` }>
						<span style={ { fontSize: 16, lineHeight: 1 } }>+</span>
					</IconButton>
				</Tooltip>
			</Stack>

			<Stack gap={ 0.5 }>
				{ rows.map( ( row ) => {
					const isExpanded = expandedId === row.id;
					const isDragOver = dragOver === row.index && dragFrom !== row.index;
					return (
						<Box
							key={ row.id }
							draggable
							onDragStart={ () => setDragFrom( row.index ) }
							onDragOver={ ( e ) => {
								e.preventDefault();
								setDragOver( row.index );
							} }
							onDrop={ () => handleDrop( row.index ) }
							onDragEnd={ () => {
								setDragFrom( null );
								setDragOver( null );
							} }
							sx={ {
								border: '1px solid',
								borderColor: isDragOver ? 'primary.main' : 'divider',
								borderRadius: 1,
								overflow: 'hidden',
								bgcolor: 'background.default',
							} }
						>
							<Stack
								direction="row"
								alignItems="center"
								gap={ 0.5 }
								onClick={ () => handleRowClick( row ) }
								sx={ {
									px: 1,
									py: 0.75,
									cursor: 'pointer',
									userSelect: 'none',
									'&:hover': { bgcolor: 'action.hover' },
								} }
							>
								<Box
									component="span"
									sx={ { color: 'text.tertiary', cursor: 'grab', fontSize: 14, lineHeight: 1 } }
									aria-hidden
								>
									⠿
								</Box>
								<Typography variant="body2" sx={ { flex: 1, fontWeight: isExpanded ? 600 : 400 } }>
									<RowTitle elementId={ row.id } fallback={ row.title } />
								</Typography>
								<Tooltip title="Duplicate">
									<IconButton
										size="tiny"
										aria-label={ `Duplicate ${ noun }` }
										onClick={ ( e ) => {
											e.stopPropagation();
											handleDuplicate( row );
										} }
									>
										<span style={ { fontSize: 13, lineHeight: 1 } }>⧉</span>
									</IconButton>
								</Tooltip>
								{ rows.length > 1 && (
									<Tooltip title="Remove">
										<IconButton
											size="tiny"
											aria-label={ `Remove ${ noun }` }
											onClick={ ( e ) => {
												e.stopPropagation();
												handleRemove( row );
											} }
										>
											<span style={ { fontSize: 14, lineHeight: 1 } }>×</span>
										</IconButton>
									</Tooltip>
								) }
							</Stack>

							<Collapse in={ isExpanded } unmountOnExit>
								<Box sx={ { px: 1.5, py: 1.5, borderTop: '1px solid', borderColor: 'divider' } }>
									<NameField elementId={ row.id } label={ `${ noun } name` } />
								</Box>
							</Collapse>
						</Box>
					);
				} ) }
			</Stack>

			{ minNotice && rows.length < minItems && (
				<Typography variant="caption" sx={ { color: 'text.tertiary' } }>
					{ minNotice }
				</Typography>
			) }
		</Stack>
	);
}

/** Row label, read live (renames fire no document command — see StackCardsControl). */
function RowTitle( { elementId, fallback } ) {
	const editorSettings = useElementEditorSettings( elementId );
	return editorSettings?.title || fallback;
}

function NameField( { elementId, label } ) {
	const editorSettings = useElementEditorSettings( elementId );
	const value = editorSettings?.title ?? '';

	return (
		<Stack gap={ 1 }>
			<Typography variant="caption" sx={ { fontWeight: 500, color: 'text.secondary' } }>
				{ label }
			</Typography>
			<TextField
				size="tiny"
				value={ value }
				onChange={ ( { target } ) =>
					updateElementEditorSettings( {
						elementId,
						settings: { title: target.value },
					} )
				}
			/>
		</Stack>
	);
}
